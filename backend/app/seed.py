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
    OperatorSkill,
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

    if not db.scalars(select(SparePart)).first():
        db.add_all([
            SparePart(name="Hydraulic Filter", sku="SP-HYD-01", stock_qty=4, reorder_level=5, unit_cost=Decimal("450.00")),
            SparePart(name="Engine Oil (5L)", sku="SP-OIL-05", stock_qty=12, reorder_level=4, unit_cost=Decimal("1600.00")),
            SparePart(name="Harvester Blade Set", sku="SP-BLD-09", stock_qty=2, reorder_level=3, unit_cost=Decimal("2400.00")),
            SparePart(name="Sprayer Nozzle Kit", sku="SP-NOZ-02", stock_qty=10, reorder_level=4, unit_cost=Decimal("250.00")),
        ])
        db.commit()
        print("Seeded spare parts inventory.")

    # Ensure full challenge fleet counts: 8 tractors, 5 seed drills, 2 combine harvesters, 2 straw reapers
    eq_types = {t.name: t for t in db.scalars(select(EquipmentType)).all()}
    existing_codes = set(db.scalars(select(Equipment.asset_code)).all())
    full_fleet = [
        ("TR-01", "Tractor + Rotavator", "Mahindra 575 DI", "1200.00", "1250.00"),
        ("TR-02", "Tractor + Rotavator", "Swaraj 855 FE", "980.00", "1000.00"),
        ("TR-03", "Tractor + Rotavator", "John Deere 5310", "640.00", "750.00"),
        ("TR-04", "Tractor + Rotavator", "Sonalika DI 750 III", "510.00", "750.00"),
        ("TR-05", "Tractor + Rotavator", "New Holland 3630 TX", "420.00", "500.00"),
        ("TR-06", "Tractor + Rotavator", "Eicher 485", "310.00", "500.00"),
        ("TR-07", "Tractor + Rotavator", "Massey Ferguson 241", "220.00", "250.00"),
        ("TR-08", "Tractor + Rotavator", "Kubota MU4501", "150.00", "250.00"),
        ("SD-01", "Seed Drill", "Zero-Till Seed Drill", "410.00", "500.00"),
        ("SD-02", "Seed Drill", "Multi-Crop Seed Drill", "320.00", "500.00"),
        ("SD-03", "Seed Drill", "Happy Seeder 9-Tyne", "210.00", "500.00"),
        ("SD-04", "Seed Drill", "Roto Seed Drill 11-Tyne", "140.00", "250.00"),
        ("SD-05", "Seed Drill", "Soybean Precision Drill", "90.00", "250.00"),
        ("CH-01", "Combine Harvester", "Kartar 4000 Harvester", "880.00", "900.00"),
        ("CH-02", "Combine Harvester", "Preet 987 Harvester", "620.00", "750.00"),
        ("SR-01", "Straw Reaper", "KSI Cropmaster 756DF — Straw Reaper", "150.00", "300.00"),
        ("SR-02", "Straw Reaper", "Vishwakarma Straw Reaper", "110.00", "300.00"),
    ]
    added_fleet = 0
    for code, type_name, model, hm, nsh in full_fleet:
        if code not in existing_codes and type_name in eq_types:
            db.add(
                Equipment(
                    equipment_type_id=eq_types[type_name].id,
                    asset_code=code,
                    name=model,
                    hour_meter=Decimal(hm),
                    next_service_hour=Decimal(nsh),
                )
            )
            added_fleet += 1
    if added_fleet:
        db.commit()
        print(f"Added {added_fleet} fleet assets.")

    # Ensure 10 operators exist with verified skills
    op_role = db.scalars(select(Role).where(Role.name == "operator")).first()
    if op_role:
        pw_hash = get_password_hash("dharti123")
        existing_phones = set(db.scalars(select(User.phone)).all())
        extra_ops = [
            ("Suresh Verma", "9826000002", "150.00", "Tractor + Rotavator"),
            ("Vikram Solanki", "9826000004", "160.00", "Combine Harvester"),
            ("Rajesh Kumar", "9826000005", "150.00", "Tractor + Rotavator"),
            ("Mahesh Patidar", "9826000006", "155.00", "Seed Drill"),
            ("Santosh Yadav", "9826000007", "150.00", "Tractor + Rotavator"),
            ("Deepak Parmar", "9826000008", "170.00", "Combine Harvester"),
            ("Harish Chouhan", "9826000009", "145.00", "Straw Reaper"),
            ("Kamlesh Malviya", "9826000010", "150.00", "Seed Drill"),
            ("Narendra Sisodiya", "9826000011", "160.00", "Tractor + Rotavator"),
            ("Prakash Rathore", "9826000012", "150.00", "Straw Reaper"),
        ]
        added_ops = 0
        for name, phone, wage, skill_type in extra_ops:
            if phone not in existing_phones:
                u = User(name=name, phone=phone, password_hash=pw_hash, role_id=op_role.id)
                db.add(u)
                db.flush()
                op = Operator(user_id=u.id, availability_status="AVAILABLE", hourly_wage=Decimal(wage))
                db.add(op)
                db.flush()
                if skill_type in eq_types:
                    db.add(OperatorSkill(operator_id=op.id, equipment_type_id=eq_types[skill_type].id, verified=True))
                added_ops += 1
        if added_ops:
            db.commit()
            print(f"Added {added_ops} operators.")


if __name__ == "__main__":
    with SessionLocal() as session:
        seed_database(session)
