from fastapi import APIRouter
from app.api.v1 import auth, billing, bookings, farmer_portal, farmers, fleet, jobs, operations

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(farmer_portal.router)
api_router.include_router(farmers.router)
api_router.include_router(fleet.router)
api_router.include_router(bookings.router)
api_router.include_router(jobs.router)
api_router.include_router(billing.router)
api_router.include_router(operations.router)
