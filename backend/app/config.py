from pydantic_settings import BaseSettings, SettingsConfigDict
class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg://civilens:civilens@db:5432/civilens"
    secret_key: str = "change-this-development-secret-before-deployment"
    access_token_minutes: int = 720
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    cors_origins: str = "http://localhost:5173"
    upload_dir: str = "/app/uploads"
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
settings=Settings()
