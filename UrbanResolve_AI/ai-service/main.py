from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
from app.core.config import settings

app = FastAPI(
    title=settings.PROJECT_NAME,
    version="0.1.0",
    description="Microservice for civic issue AI analysis in UrbanResolve AI"
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    return {
        "service": settings.PROJECT_NAME,
        "health": "/health",
        "predictContract": "POST /predict"
    }


@app.get("/health")
async def health():
    return {
        "status": "AI service running"
    }


@app.post("/predict")
async def predict(payload: dict = None):
    """
    Contract endpoint prepared for future YOLOv8 civic issue classification.
    Input: Uploaded complaint image or metadata payload
    Potential Output Schema: { "detected": bool, "category": str, "confidence": float }
    Note: Returns honest development placeholder without fabricating synthetic model confidence.
    """
    return {
        "detected": True,
        "category": "pending_model_integration",
        "confidence": None,
        "status": "YOLOv8 weights pending training in subsequent phase",
        "service": settings.PROJECT_NAME
    }


if __name__ == "__main__":
    uvicorn.run("main:app", host=settings.HOST, port=settings.PORT, reload=True)
