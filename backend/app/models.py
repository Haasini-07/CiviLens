from sqlalchemy import String, Integer, Boolean, DateTime, ForeignKey, Text, Float
from sqlalchemy.orm import Mapped, mapped_column, relationship
from datetime import datetime
from .database import Base
class User(Base):
    __tablename__="users"
    id:Mapped[int]=mapped_column(primary_key=True)
    name:Mapped[str]=mapped_column(String(120))
    email:Mapped[str]=mapped_column(String(180),unique=True,index=True)
    password_hash:Mapped[str]=mapped_column(String(255))
    role:Mapped[str]=mapped_column(String(30),default="citizen")
    department_id:Mapped[int|None]=mapped_column(ForeignKey("departments.id"),nullable=True)
    created_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
class Department(Base):
    __tablename__="departments"
    id:Mapped[int]=mapped_column(primary_key=True)
    name:Mapped[str]=mapped_column(String(180),unique=True)
    jurisdiction:Mapped[str]=mapped_column(String(180),default="Tamil Nadu")
    description:Mapped[str]=mapped_column(Text,default="")
    response_rate:Mapped[float]=mapped_column(Float,default=82)
    timely_rate:Mapped[float]=mapped_column(Float,default=76)
    avg_days:Mapped[float]=mapped_column(Float,default=21)
    rejection_rate:Mapped[float]=mapped_column(Float,default=8)
    historical_score:Mapped[float]=mapped_column(Float,default=80)
    is_synthetic:Mapped[bool]=mapped_column(Boolean,default=True)
class Request(Base):
    __tablename__="requests"
    id:Mapped[int]=mapped_column(primary_key=True)
    reference:Mapped[str]=mapped_column(String(32),unique=True,index=True)
    service_type:Mapped[str]=mapped_column(String(20),index=True)
    title:Mapped[str]=mapped_column(String(240))
    description:Mapped[str]=mapped_column(Text)
    language:Mapped[str]=mapped_column(String(30),default="English")
    status:Mapped[str]=mapped_column(String(40),default="Submitted")
    citizen_id:Mapped[int]=mapped_column(ForeignKey("users.id"))
    department_id:Mapped[int|None]=mapped_column(ForeignKey("departments.id"),nullable=True)
    assigned_to:Mapped[int|None]=mapped_column(ForeignKey("users.id"),nullable=True)
    created_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
    deadline:Mapped[datetime]
    updated_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow,onupdate=datetime.utcnow)
    citizen=relationship("User",foreign_keys=[citizen_id])
    department=relationship("Department")
    officer=relationship("User",foreign_keys=[assigned_to])
class Draft(Base):
    __tablename__="drafts"
    id:Mapped[int]=mapped_column(primary_key=True)
    citizen_id:Mapped[int]=mapped_column(ForeignKey("users.id"))
    service_type:Mapped[str]=mapped_column(String(20))
    title:Mapped[str]=mapped_column(String(240))
    content:Mapped[str]=mapped_column(Text)
    department_id:Mapped[int|None]=mapped_column(ForeignKey("departments.id"),nullable=True)
    updated_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow,onupdate=datetime.utcnow)
class Activity(Base):
    __tablename__="activities"
    id:Mapped[int]=mapped_column(primary_key=True)
    request_id:Mapped[int]=mapped_column(ForeignKey("requests.id"))
    actor_id:Mapped[int|None]=mapped_column(ForeignKey("users.id"),nullable=True)
    status:Mapped[str]=mapped_column(String(40))
    note:Mapped[str]=mapped_column(Text,default="")
    created_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
class Document(Base):
    __tablename__="documents"
    id:Mapped[int]=mapped_column(primary_key=True)
    request_id:Mapped[int]=mapped_column(ForeignKey("requests.id"))
    filename:Mapped[str]=mapped_column(String(255))
    stored_name:Mapped[str]=mapped_column(String(255))
    uploaded_by:Mapped[int]=mapped_column(ForeignKey("users.id"))
    created_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
class Notification(Base):
    __tablename__="notifications"
    id:Mapped[int]=mapped_column(primary_key=True)
    user_id:Mapped[int]=mapped_column(ForeignKey("users.id"))
    message:Mapped[str]=mapped_column(Text)
    is_read:Mapped[bool]=mapped_column(Boolean,default=False)
    created_at:Mapped[datetime]=mapped_column(DateTime,default=datetime.utcnow)
