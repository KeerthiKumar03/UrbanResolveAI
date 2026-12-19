import os
from dotenv import load_dotenv

load_dotenv()

class Settings:
    PROJECT_NAME: str = "UrbanResolve AI - AI Service"
    HOST: str = os.getenv("HOST", "0.0.0.0")
    PORT: int = int(os.getenv("PORT", 8000))
    SERVER_URL: str = os.getenv("SERVER_URL", "http://localhost:5000")

settings = Settings()
