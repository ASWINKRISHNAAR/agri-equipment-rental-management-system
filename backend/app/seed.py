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
    SparePart,
    SubsidyClaim,
    User,
    Village,
)


def seed_database(db: Session) -> None:
    if not db.scalars(select(Role)).first():
        roles = {name: Role(name=name) for name in ("owner", "manager", "operator", "finance")}
        db.add_all(roles.values())
        db.flush()

        pw_hash = get_password_hash("dharti123")
        manager = User(name="Ramesh Patel", phone="9826000001", password_hash=pw_hash, role_id=roles["manager"].id)
        op_user = User(name="Suresh Verma", phone="9826000002", password_hash=pw_hash, role_id=roles["operator"].id)
        op_user2 = User(name="Vikram Solanki", phone="9826000004", password_hash=pw_hash, role_id=roles["operator"].id)
        finance = User(name="Anita Sharma", phone="9826000003", password_hash=pw_hash, role_id=roles["finance"].id)
        db.add_all([manager, op_user, op_user2, finance])
        db.flush()

        db.add_all([
            Operator(user_id=op_user.id, availability_status="AVAILABLE", hourly_wage=Decimal("150.00")),
            Operator(user_id=op_user2.id, availability_status="AVAILABLE", hourly_wage=Decimal("160.00")),
        ])

        v1 = Village(name="Depalpur", district="Indore", travel_minutes_from_hub=25)
        v2 = Village(name="Sanwer", district="Indore", travel_minutes_from_hub=30)
        v3 = Village(name="Mhow", district="Indore", travel_minutes_from_hub=35)
        v4 = Village(name="Hatod", district="Indore", travel_minutes_from_hub=20)
        db.add_all([v1, v2, v3, v4])
        db.flush()

        f1 = Farmer(name="Mohanlal Yadav", phone="9826111111", village_id=v1.id, preferred_language="hi")
        f2 = Farmer(name="Kailash Patidar", phone="9826222222", village_id=v2.id, preferred_language="hi")
        f3 = Farmer(name="Savitri Bai", phone="9826333333", village_id=v3.id, preferred_language="hi")
        f4 = Farmer(name="Dinesh Chouhan", phone="9826444444", village_id=v4.id, preferred_language="hi")
        db.add_all([f1, f2, f3, f4])
        db.flush()

        db.add_all([
            Field(farmer_id=f1.id, label="North Black Soil", area_acres=Decimal("4.50"), original_area=Decimal("4.50"), original_unit="acre", crop="Soybean"),
            Field(farmer_id=f2.id, label="Riverbank Plot", area_acres=Decimal("3.00"), original_area=Decimal("3.00"), original_unit="acre", crop="Wheat"),
            Field(farmer_id=f3.id, label="Canal Side", area_acres=Decimal("2.50"), original_area=Decimal("2.50"), original_unit="acre", crop="Gram"),
            Field(farmer_id=f4.id, label="East Ridge", area_acres=Decimal("5.00"), original_area=Decimal("5.00"), original_unit="acre", crop="Wheat"),
        ])

        et_tractor = EquipmentType(name="Tractor + Rotavator", billing_basis="hour", default_rate=Decimal("1000.00"))
        et_drill = EquipmentType(name="Seed Drill", billing_basis="acre", default_rate=Decimal("900.00"))
        et_harvester = EquipmentType(name="Combine Harvester", billing_basis="acre", default_rate=Decimal("2000.00"))
        et_reaper = EquipmentType(name="Straw Reaper", billing_basis="acre", default_rate=Decimal("800.00"))
        et_sprayer = EquipmentType(name="Power Sprayer", billing_basis="day", default_rate=Decimal("300.00"), is_small_tool=True)
        db.add_all([et_tractor, et_drill, et_harvester, et_reaper, et_sprayer])
        db.flush()

        eq1 = Equipment(equipment_type_id=et_tractor.id, asset_code="TR-01", name="Mahindra 575 DI", hour_meter=Decimal("1200.00"), next_service_hour=Decimal("1250.00"))
        eq2 = Equipment(equipment_type_id=et_tractor.id, asset_code="TR-02", name="Swaraj 855 FE", hour_meter=Decimal("980.00"), next_service_hour=Decimal("1000.00"))
        eq3 = Equipment(equipment_type_id=et_drill.id, asset_code="SD-01", name="Zero-Till Seed Drill", hour_meter=Decimal("410.00"), next_service_hour=Decimal("500.00"))
        eq4 = Equipment(equipment_type_id=et_harvester.id, asset_code="CH-01", name="Kartar 4000 Harvester", hour_meter=Decimal("880.00"), next_service_hour=Decimal("900.00"))
        eq5 = Equipment(equipment_type_id=et_reaper.id, asset_code="SR-01", name="Vishwakarma Straw Reaper", hour_meter=Decimal("150.00"), next_service_hour=Decimal("300.00"))
        eq6 = Equipment(equipment_type_id=et_sprayer.id, asset_code="TL-01", name="Battery Knapsack Sprayer", hour_meter=Decimal("0.00"), next_service_hour=Decimal("100.00"))
        db.add_all([eq1, eq2, eq3, eq4, eq5, eq6])
        db.flush()

        db.add(
            SubsidyClaim(
                equipment_id=eq4.id,
                claim_percent=Decimal("40.00"),
                purchase_cost=Decimal("1800000.00"),
                claim_amount=Decimal("720000.00"),
                status="APPROVED",
            )
        )
        db.commit()
        print("Seeded core Dharti Agri Rentals demo data.")

    owner_role = db.scalars(select(Role).where(Role.name == "owner")).first()
    owner = db.scalars(select(User).where(User.phone == "9826000005")).first()
    if owner_role and not owner:
        db.add(
            User(
                name="Dharti Owner",
                phone="9826000005",
                password_hash=get_password_hash("dharti123"),
                role_id=owner_role.id,
            )
        )
        db.commit()

    if not db.scalars(select(SparePart)).first():
        db.add_all([
            SparePart(name="Hydraulic Filter", sku="SP-HYD-01", stock_qty=4, reorder_level=5, unit_cost=Decimal("450.00")),
            SparePart(name="Engine Oil (5L)", sku="SP-OIL-05", stock_qty=12, reorder_level=4, unit_cost=Decimal("1600.00")),
            SparePart(name="Harvester Blade Set", sku="SP-BLD-09", stock_qty=2, reorder_level=3, unit_cost=Decimal("2400.00")),
            SparePart(name="Sprayer Nozzle Kit", sku="SP-NOZ-02", stock_qty=10, reorder_level=4, unit_cost=Decimal("250.00")),
        ])
        db.commit()
        print("Seeded spare parts inventory.")


if __name__ == "__main__":
    with SessionLocal() as session:
        seed_database(session)
