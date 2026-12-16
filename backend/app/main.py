from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc
from pydantic import BaseModel, EmailStr
from datetime import datetime,timedelta
from pathlib import Path
import secrets, shutil, os
from .database import Base,engine,get_db,SessionLocal
from .models import User,Department,Request,Draft,Activity,Document,Notification
from .security import hash_password,verify_password,create_token,decode_token
from . import ai
from .config import settings
app=FastAPI(title="CiviLens API",version="1.0.0")
app.add_middleware(CORSMiddleware,allow_origins=[x.strip() for x in settings.cors_origins.split(",")],allow_credentials=True,allow_methods=["*"],allow_headers=["*"])
Base.metadata.create_all(bind=engine)
Path(settings.upload_dir).mkdir(parents=True,exist_ok=True)
oauth=OAuth2PasswordBearer(tokenUrl="/api/auth/login")
connections=[]
class Register(BaseModel): name:str; email:EmailStr; password:str
class Login(BaseModel): email:EmailStr; password:str
class DraftIn(BaseModel): service_type:str; title:str; content:str; department_id:int|None=None
class RequestIn(BaseModel): service_type:str; title:str; description:str; language:str="English"; department_id:int|None=None
class StatusIn(BaseModel): status:str; note:str=""
class AssignIn(BaseModel): officer_id:int
class ResponseIn(BaseModel): content:str
async def current_user(token:str=Depends(oauth),db:Session=Depends(get_db)):
    uid=decode_token(token); user=db.get(User,uid) if uid else None
    if not user: raise HTTPException(401,"Invalid or expired session")
    return user
def require_roles(*roles):
    async def checker(user:User=Depends(current_user)):
        if user.role not in roles: raise HTTPException(403,"Insufficient permissions")
        return user
    return checker
async def broadcast(payload):
    for ws in list(connections):
        try: await ws.send_json(payload)
        except: connections.remove(ws)
def seed():
    db=SessionLocal()
    if not db.query(Department).first():
        names=["Public Works Department","Health and Family Welfare Department","School Education Department","Municipal Administration and Water Supply Department","Transport Department","Tamil Nadu Generation and Distribution Corporation"]
        for i,n in enumerate(names): db.add(Department(name=n,jurisdiction="Tamil Nadu",description="Fictional demo department record",response_rate=82-i*2,timely_rate=76-i,avg_days=18+i*2,rejection_rate=7+i,historical_score=80-i*2))
        db.commit()
    if not db.query(User).filter(User.email=="citizen@civilens.demo").first():
        dep=db.query(Department).first()
        for name,email,pw,role,did in [("Demo Citizen","citizen@civilens.demo","Citizen@123","citizen",None),("Demo Administrator","admin@civilens.demo","Admin@123","admin",None),("Demo Department Officer","officer@civilens.demo","Officer@123", "officer",dep.id)]: db.add(User(name=name,email=email,password_hash=hash_password(pw),role=role,department_id=did))
        db.commit()
    db.close()
seed()
@app.get("/api/health")
def health(): return {"status":"ok","service":"CiviLens API"}
@app.post("/api/auth/register")
def register(data:Register,db:Session=Depends(get_db)):
    if db.query(User).filter(User.email==data.email).first(): raise HTTPException(409,"Email already registered")
    u=User(name=data.name,email=data.email,password_hash=hash_password(data.password),role="citizen"); db.add(u); db.commit(); db.refresh(u)
    return {"token":create_token(u.id),"user":user_out(u)}
@app.post("/api/auth/login")
def login(data:Login,db:Session=Depends(get_db)):
    u=db.query(User).filter(User.email==data.email).first()
    if not u or not verify_password(data.password,u.password_hash): raise HTTPException(401,"Incorrect email or password")
    return {"token":create_token(u.id),"user":user_out(u)}
def user_out(u): return {"id":u.id,"name":u.name,"email":u.email,"role":u.role,"department_id":u.department_id}
@app.get("/api/auth/me")
def me(u:User=Depends(current_user)): return user_out(u)
@app.get("/api/departments")
def departments(db:Session=Depends(get_db),u:User=Depends(current_user)):
    out=[]
    for d in db.query(Department).all():
        score=round(.25*d.response_rate+.25*d.timely_rate+.15*max(0,100-d.avg_days*2)+.15*(100-d.rejection_rate)+.20*d.historical_score)
        out.append({"id":d.id,"name":d.name,"jurisdiction":d.jurisdiction,"description":d.description,"score":score,"metrics":{"response_rate":d.response_rate,"timely_rate":d.timely_rate,"average_days":d.avg_days,"rejection_rate":d.rejection_rate,"historical_performance":d.historical_score},"data_confidence":"Low – synthetic demo dataset","is_synthetic":True})
    return out
@app.post("/api/ai/recommend")
def recommend(data:dict,u:User=Depends(current_user)):
    if not data.get("description"): raise HTTPException(400,"Description required")
    return ai.recommend(data["description"])
@app.post("/api/ai/draft")
async def make_draft(data:dict,u:User=Depends(current_user)):
    st=data.get("service_type","RTI").upper()
    if st not in ["RTI","GRIEVANCE"]: raise HTTPException(400,"Choose RTI or GRIEVANCE")
    return {"content":await ai.draft(st,data.get("description",""),data.get("language","English")),"provider":"configured LLM" if settings.llm_api_key else "local template fallback"}
@app.post("/api/drafts")
def save_draft(data:DraftIn,db:Session=Depends(get_db),u:User=Depends(current_user)):
    if data.service_type not in ["RTI","GRIEVANCE"]: raise HTTPException(400,"Invalid service")
    d=Draft(citizen_id=u.id,service_type=data.service_type,title=data.title,content=data.content,department_id=data.department_id); db.add(d); db.commit(); db.refresh(d); return draft_out(d)
def draft_out(d): return {"id":d.id,"service_type":d.service_type,"title":d.title,"content":d.content,"department_id":d.department_id,"updated_at":d.updated_at.isoformat()}
@app.get("/api/drafts")
def drafts(db:Session=Depends(get_db),u:User=Depends(current_user)):
    return [draft_out(x) for x in db.query(Draft).filter(Draft.citizen_id==u.id).order_by(desc(Draft.updated_at)).all()]
@app.delete("/api/drafts/{draft_id}")
def delete_draft(draft_id:int,db:Session=Depends(get_db),u:User=Depends(current_user)):
    d=db.get(Draft,draft_id)
    if not d or d.citizen_id!=u.id: raise HTTPException(404,"Draft not found")
    db.delete(d); db.commit(); return {"ok":True}
@app.post("/api/requests")
async def submit(data:RequestIn,db:Session=Depends(get_db),u:User=Depends(current_user)):
    st=data.service_type.upper()
    if st not in ["RTI","GRIEVANCE"]: raise HTTPException(400,"Invalid service type")
    dept=db.get(Department,data.department_id) if data.department_id else None
    if data.department_id and not dept: raise HTTPException(404,"Department not found")
    days=30 if st=="RTI" else 21
    r=Request(reference=("RTI" if st=="RTI" else "GRV")+"-"+secrets.token_hex(4).upper(),service_type=st,title=data.title,description=data.description,language=data.language,status="Submitted",citizen_id=u.id,department_id=dept.id if dept else None,deadline=datetime.utcnow()+timedelta(days=days))
    db.add(r); db.commit(); db.refresh(r); db.add(Activity(request_id=r.id,actor_id=u.id,status="Submitted",note="Submitted through CiviLens simulated workflow.")); db.add(Notification(user_id=u.id,message=f"{r.reference} has been submitted in the demo workflow.")); db.commit(); await broadcast({"event":"request_updated","reference":r.reference}); return request_out(r,db,u)
def request_out(r,db,u=None):
    return {"id":r.id,"reference":r.reference,"service_type":r.service_type,"title":r.title,"description":r.description,"status":r.status,"citizen_id":r.citizen_id,"citizen_name":r.citizen.name if r.citizen else "","department_id":r.department_id,"department":r.department.name if r.department else "Not assigned","assigned_to":r.assigned_to,"officer":r.officer.name if r.officer else None,"created_at":r.created_at.isoformat(),"deadline":r.deadline.isoformat(),"days_remaining":max(0,(r.deadline.date()-datetime.utcnow().date()).days),"overdue":datetime.utcnow()>r.deadline}
@app.get("/api/requests")
def list_requests(db:Session=Depends(get_db),u:User=Depends(current_user)):
    q=db.query(Request).order_by(desc(Request.created_at))
    if u.role=="citizen": q=q.filter(Request.citizen_id==u.id)
    elif u.role=="officer": q=q.filter(Request.department_id==u.department_id)
    return [request_out(r,db,u) for r in q.all()]
@app.get("/api/requests/{rid}")
def get_request(rid:int,db:Session=Depends(get_db),u:User=Depends(current_user)):
    r=db.get(Request,rid)
    if not r or (u.role=="citizen" and r.citizen_id!=u.id) or (u.role=="officer" and r.department_id!=u.department_id): raise HTTPException(404,"Request not found")
    return {**request_out(r,db,u),"activities":[{"status":a.status,"note":a.note,"created_at":a.created_at.isoformat()} for a in db.query(Activity).filter(Activity.request_id==rid).order_by(Activity.created_at).all()],"documents":[{"id":x.id,"filename":x.filename} for x in db.query(Document).filter(Document.request_id==rid).all()]}
@app.post("/api/requests/{rid}/assign")
def assign(rid:int,data:AssignIn,db:Session=Depends(get_db),u:User=Depends(require_roles("admin"))):
    r=db.get(Request,rid); officer=db.get(User,data.officer_id)
    if not r or not officer or officer.role!="officer" or officer.department_id!=r.department_id: raise HTTPException(400,"Choose an officer in the request department")
    r.assigned_to=officer.id; db.add(Activity(request_id=rid,actor_id=u.id,status=r.status,note=f"Assigned to {officer.name}.")); db.add(Notification(user_id=r.citizen_id,message=f"{r.reference} was assigned to a department officer.")); db.commit(); return request_out(r,db,u)
@app.patch("/api/requests/{rid}/status")
async def update_status(rid:int,data:StatusIn,db:Session=Depends(get_db),u:User=Depends(current_user)):
    r=db.get(Request,rid)
    if not r: raise HTTPException(404,"Request not found")
    if u.role=="citizen" or (u.role=="officer" and r.department_id!=u.department_id) or u.role not in ["admin","officer"]: raise HTTPException(403,"Not authorized")
    allowed={"RTI":["Received","Under Review","Response Provided","Transferred","Rejected","Partially Answered","Appeal Filed","Closed"],"GRIEVANCE":["Received","Assigned","In Progress","Resolved","Rejected","Closed"]}
    if data.status not in allowed[r.service_type]: raise HTTPException(400,"Status is not valid for this workflow")
    r.status=data.status; db.add(Activity(request_id=rid,actor_id=u.id,status=data.status,note=data.note)); db.add(Notification(user_id=r.citizen_id,message=f"{r.reference}: status updated to {data.status}. {data.note}")); db.commit(); await broadcast({"event":"request_updated","reference":r.reference,"status":r.status}); return request_out(r,db,u)
@app.post("/api/requests/{rid}/documents")
async def upload_doc(rid:int,file:UploadFile=File(...),db:Session=Depends(get_db),u:User=Depends(current_user)):
    r=db.get(Request,rid)
    if not r or (u.role=="citizen" and r.citizen_id!=u.id) or (u.role=="officer" and r.department_id!=u.department_id): raise HTTPException(404,"Request not found")
    if file.size and file.size>10*1024*1024: raise HTTPException(413,"Maximum file size is 10 MB")
    ext=Path(file.filename).suffix[:12]; stored=secrets.token_hex(16)+ext; dest=Path(settings.upload_dir)/stored
    with dest.open("wb") as f: shutil.copyfileobj(file.file,f)
    doc=Document(request_id=rid,filename=file.filename,stored_name=stored,uploaded_by=u.id); db.add(doc); db.commit(); db.refresh(doc); return {"id":doc.id,"filename":doc.filename}
@app.get("/api/documents/{doc_id}")
def download_doc(doc_id:int,db:Session=Depends(get_db),u:User=Depends(current_user)):
    d=db.get(Document,doc_id); r=db.get(Request,d.request_id) if d else None
    if not d or not r or (u.role=="citizen" and r.citizen_id!=u.id) or (u.role=="officer" and r.department_id!=u.department_id): raise HTTPException(404,"Document not found")
    return FileResponse(Path(settings.upload_dir)/d.stored_name,filename=d.filename)
@app.get("/api/analytics")
def analytics(db:Session=Depends(get_db),u:User=Depends(current_user)):
    q=db.query(Request)
    if u.role=="officer": q=q.filter(Request.department_id==u.department_id)
    if u.role=="citizen": q=q.filter(Request.citizen_id==u.id)
    rows=q.all(); return {"total":len(rows),"pending":sum(r.status not in ["Closed","Resolved","Response Provided","Rejected"] for r in rows),"overdue":sum(datetime.utcnow()>r.deadline and r.status not in ["Closed","Resolved","Response Provided","Rejected"] for r in rows),"rti":sum(r.service_type=="RTI" for r in rows),"grievances":sum(r.service_type=="GRIEVANCE" for r in rows)}
@app.get("/api/notifications")
def notifications(db:Session=Depends(get_db),u:User=Depends(current_user)):
    return [{"id":n.id,"message":n.message,"is_read":n.is_read,"created_at":n.created_at.isoformat()} for n in db.query(Notification).filter(Notification.user_id==u.id).order_by(desc(Notification.created_at)).limit(30).all()]
@app.get("/api/officers")
def officers(db:Session=Depends(get_db),u:User=Depends(require_roles("admin"))):
    return [user_out(x) for x in db.query(User).filter(User.role=="officer").all()]
@app.websocket("/api/ws")
async def websocket(ws:WebSocket):
    await ws.accept(); connections.append(ws)
    try:
        while True: await ws.receive_text()
    except WebSocketDisconnect:
        if ws in connections: connections.remove(ws)
