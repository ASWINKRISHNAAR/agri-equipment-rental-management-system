from decimal import Decimal
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_password_hash
from app.db.session import SessionLocal
from app.models.domain import (
    Equipment,
    EquipmentType,
    Farmer,
    Field,
    Operator,
    Role,
    SubsidyClaim,
    User,
    Village,
)


def seed_database(db: Session) -> None:
    if db.scalars(select(Role)).first():
        print("Database already seeded.")
        return

    roles = {name: Role(name=name) for name in ("owner", "manager", "operator", "finance")}
    db.add_all(roles.values())
    db.flush()

    pw_hash = get_password_hash("dharti123")
    manager = User(name="Ramesh Patel", phone="9826000001", password_hash=pw_hash, role_id=roles["manager"].id)
    op_user = User(name="Suresh Verma", phone="9826000002", password_hash=pw_hash, role_id=roles["operator"].id)
    finance = User(name="Anita Sharma", phone="9826000003", password_hash=pw_hash, role_id=roles["finance"].id)
    db.add_all([manager, op_user, finance])
    db.flush()

    operator = Operator(user_id=op_user.id, availability_status="AVAILABLE", hourly_wage=Decimal("150.00"))
    db.add(operator)

    v1 = Village(name="Depalpur", district="Indore", travel_minutes_from_hub=25)
    v2 = Village(name="Sanwer", district="Indore", travel_minutes_from_hub=30)
    v3 = Village(name="Mhow", district="Indore", travel_minutes_from_hub=35)
    db.add_all([v1, v2, v3])
    db.flush()

    f1 = Farmer(name="Mohanlal Yadav", phone="9826111111", village_id=v1.id, preferred_language="hi")
    f2 = Farmer(name="Kailash Patidar", phone="9826222222", village_id=v2.id, preferred_language="hi")
    db.add_all([f1, f2])
    db.flush()

    db.add_all([
        Field(farmer_id=f1.id, label="North Black Soil", area_acres=Decimal("4.50"), original_area=Decimal("4.50"), original_unit="acre", crop="Soybean"),
        Field(farmer_id=f2.id, label="Riverbank Plot", area_acres=Decimal("3.00"), original_area=Decimal("3.00"), original_unit="acre", crop="Wheat"),
    ])

    et_tractor = EquipmentType(name="Tractor + Rotavator", billing_basis="hour", default_rate=Decimal("1000.00"))
    et_drill = EquipmentType(name="Seed Drill", billing_basis="acre", default_rate=Decimal("900.00"))
    et_harvester = EquipmentType(name="Combine Harvester", billing_basis="acre", default_rate=Decimal("2000.00"))
    et_sprayer = EquipmentType(name="Power Sprayer", billing_basis="day", default_rate=Decimal("300.00"), is_small_tool=True)
    db.add_all([et_tractor, et_drill, et_harvester, et_sprayer])
    db.flush()

    eq1 = Equipment(equipment_type_id=et_tractor.id, asset_code="TR-01", name="Mahindra 575 DI", hour_meter=Decimal("1200.00"), next_service_hour=Decimal("1250.00"))
    eq2 = Equipment(equipment_type_id=et_drill.id, asset_code="SD-01", name="Zero-Till Seed Drill", hour_meter=Decimal("410.00"), next_service_hour=Decimal("500.00"))
    eq3 = Equipment(equipment_type_id=et_harvester.id, asset_code="CH-01", name="Kartar 4000 Harvester", hour_meter=Decimal("880.00"), next_service_hour=Decimal("900.00"))
    eq4 = Equipment(equipment_type_id=et_sprayer.id, asset_code="TL-01", name="Battery Knapsack Sprayer", hour_meter=Decimal("0.00"), next_service_hour=Decimal("100.00"))
    db.add_all([eq1, eq2, eq3, eq4])
    db.flush()

    db.add(
        SubsidyClaim(
            equipment_id=eq3.id,
            claim_percent=Decimal("40.00"),
            purchase_cost=Decimal("1800000.00"),
            claim_amount=Decimal("720000.00"),
            status="APPROVED",
        )
    )
    db.commit()
    print("Seeded Dharti Agri Rentals demo data.")


if __name__ == "__main__":
    with SessionLocal() as session:
        seed_database(session)
