from passlib.context import CryptContext
from jose import jwt, JWTError
from datetime import datetime, timedelta
from .config import settings
pwd=CryptContext(schemes=["bcrypt"],deprecated="auto")
ALGORITHM="HS256"
def hash_password(p): return pwd.hash(p)
def verify_password(p,h): return pwd.verify(p,h)
def create_token(user_id:int):
    exp=datetime.utcnow()+timedelta(minutes=settings.access_token_minutes)
    return jwt.encode({"sub":str(user_id),"exp":exp},settings.secret_key,algorithm=ALGORITHM)
def decode_token(token):
    try: return int(jwt.decode(token,settings.secret_key,algorithms=[ALGORITHM])["sub"])
    except (JWTError,ValueError,KeyError): return None
