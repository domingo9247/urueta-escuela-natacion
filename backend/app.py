from __future__ import annotations

import os
import sqlite3
import tempfile
from datetime import date, datetime
from pathlib import Path

from flask import Flask, g, jsonify, request
from flask_cors import CORS
from openpyxl import load_workbook


BASE_DIR = Path(__file__).resolve().parent
if os.getenv("URUETA_DATABASE_PATH"):
    DATABASE = Path(os.getenv("URUETA_DATABASE_PATH", ""))
elif os.getenv("VERCEL") or os.getenv("AWS_LAMBDA_FUNCTION_NAME") or os.name != "nt":
    DATABASE = Path(tempfile.gettempdir()) / "urueta.sqlite"
else:
    DATABASE = BASE_DIR / "instance" / "urueta.sqlite"


def create_app() -> Flask:
    app = Flask(__name__)
    CORS(app)
    app.config["DATABASE"] = str(DATABASE)
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    app.wsgi_app = ApiPrefixMiddleware(app.wsgi_app)

    with app.app_context():
        init_db()

    @app.teardown_appcontext
    def close_db(_error: Exception | None = None) -> None:
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.get("/api/health")
    def health():
        return jsonify({"ok": True, "app": "Urueta Escuela de Natación"})

    @app.post("/api/login")
    def login():
        payload = request.get_json(force=True)
        username = str(payload.get("username", "")).strip().lower()
        password = str(payload.get("password", ""))

        demo_username = os.getenv("URUETA_ADMIN_USER", "admin").lower()
        demo_password = os.getenv("URUETA_ADMIN_PASSWORD", "urueta2026")
        if username != demo_username or password != demo_password:
            return jsonify({"error": "Usuario o contraseña incorrectos"}), 401

        return jsonify(
            {
                "user": {
                    "name": "Administradora",
                    "role": "admin",
                }
            }
        )

    @app.get("/api/dashboard")
    def dashboard():
        today = get_today()
        clients = get_clients_with_status(today)
        month_key = today.strftime("%Y-%m")
        db = get_db()
        event_count = db.execute(
            "SELECT COUNT(*) AS total FROM events WHERE substr(event_date, 1, 7) = ?",
            (month_key,),
        ).fetchone()["total"]

        paid = sum(1 for client in clients if client["payment_status"] == "pagado")
        overdue = sum(1 for client in clients if client["payment_status"] == "vencido")
        pending = sum(1 for client in clients if client["payment_status"] == "por_pagar")

        return jsonify(
            {
                "period": month_key,
                "cut_day": 1,
                "due_day": 15,
                "totals": {
                    "clients": len(clients),
                    "paid": paid,
                    "pending": pending,
                    "overdue": overdue,
                    "events": event_count,
                },
                "clients": clients,
            }
        )

    @app.get("/api/clients")
    def list_clients():
        return jsonify(get_clients_with_status(get_today()))

    @app.post("/api/clients")
    def create_client():
        payload = request.get_json(force=True)
        required = ["name", "phone", "plan"]
        missing = [field for field in required if not payload.get(field)]
        if missing:
            return jsonify({"error": f"Campos requeridos: {', '.join(missing)}"}), 400

        db = get_db()
        cursor = db.execute(
            """
            INSERT INTO clients (name, phone, email, plan, monthly_fee, active)
            VALUES (?, ?, ?, ?, ?, 1)
            """,
            (
                payload["name"].strip(),
                payload["phone"].strip(),
                payload.get("email", "").strip(),
                payload["plan"].strip(),
                float(payload.get("monthly_fee") or 0),
            ),
        )
        db.commit()
        return jsonify({"id": cursor.lastrowid}), 201

    @app.put("/api/clients/<int:client_id>")
    def update_client(client_id: int):
        payload = request.get_json(force=True)
        required = ["name", "phone", "plan"]
        missing = [field for field in required if not payload.get(field)]
        if missing:
            return jsonify({"error": f"Campos requeridos: {', '.join(missing)}"}), 400

        db = get_db()
        cursor = db.execute(
            """
            UPDATE clients
            SET name = ?, phone = ?, email = ?, plan = ?, monthly_fee = ?
            WHERE id = ? AND active = 1
            """,
            (
                payload["name"].strip(),
                payload["phone"].strip(),
                payload.get("email", "").strip(),
                payload["plan"].strip(),
                float(payload.get("monthly_fee") or 0),
                client_id,
            ),
        )
        db.commit()

        if cursor.rowcount == 0:
            return jsonify({"error": "Cliente no encontrado"}), 404
        return jsonify({"id": client_id})

    @app.get("/api/payments")
    def list_payments():
        db = get_db()
        rows = db.execute(
            """
            SELECT payments.*, clients.name AS client_name
            FROM payments
            JOIN clients ON clients.id = payments.client_id
            ORDER BY payment_date DESC, payments.id DESC
            """
        ).fetchall()
        return jsonify([dict(row) for row in rows])

    @app.post("/api/payments")
    def create_payment():
        payload = request.get_json(force=True)
        required = ["client_id", "amount", "payment_date"]
        missing = [field for field in required if not payload.get(field)]
        if missing:
            return jsonify({"error": f"Campos requeridos: {', '.join(missing)}"}), 400

        payment_date = parse_iso_date(payload["payment_date"])
        db = get_db()
        cursor = db.execute(
            """
            INSERT INTO payments (client_id, amount, payment_date, period, method)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                int(payload["client_id"]),
                float(payload["amount"]),
                payment_date.isoformat(),
                payment_date.strftime("%Y-%m"),
                payload.get("method", "efectivo"),
            ),
        )
        db.commit()
        return jsonify({"id": cursor.lastrowid}), 201

    @app.get("/api/events")
    def list_events():
        db = get_db()
        rows = db.execute(
            "SELECT * FROM events ORDER BY event_date ASC, id ASC"
        ).fetchall()
        return jsonify([dict(row) for row in rows])

    @app.post("/api/events")
    def create_event():
        payload = request.get_json(force=True)
        required = ["title", "event_date"]
        missing = [field for field in required if not payload.get(field)]
        if missing:
            return jsonify({"error": f"Campos requeridos: {', '.join(missing)}"}), 400

        db = get_db()
        cursor = db.execute(
            "INSERT INTO events (title, event_date, notes) VALUES (?, ?, ?)",
            (
                payload["title"].strip(),
                parse_iso_date(payload["event_date"]).isoformat(),
                payload.get("notes", "").strip(),
            ),
        )
        db.commit()
        return jsonify({"id": cursor.lastrowid}), 201

    @app.get("/api/pending-payments")
    def pending_payments():
        clients = get_clients_with_status(get_today())
        return jsonify(
            [
                client
                for client in clients
                if client["payment_status"] in {"por_pagar", "vencido"}
            ]
        )

    @app.post("/api/import-excel")
    def import_excel():
        uploaded = request.files.get("file")
        if uploaded is None:
            return jsonify({"error": "Adjunta un archivo .xlsx"}), 400

        workbook = load_workbook(uploaded, data_only=True)
        sheet = workbook.active
        headers = [normalize_header(cell.value) for cell in sheet[1]]
        created = 0
        db = get_db()

        for row in sheet.iter_rows(min_row=2, values_only=True):
            record = dict(zip(headers, row))
            name = clean_cell(record.get("nombre") or record.get("name"))
            if not name:
                continue

            db.execute(
                """
                INSERT INTO clients (name, phone, email, plan, monthly_fee, active)
                VALUES (?, ?, ?, ?, ?, 1)
                """,
                (
                    name,
                    clean_cell(record.get("telefono") or record.get("phone")),
                    clean_cell(record.get("email") or record.get("correo")),
                    clean_cell(record.get("plan")) or "Mensual",
                    float(record.get("mensualidad") or record.get("monthly_fee") or 0),
                ),
            )
            created += 1

        db.commit()
        return jsonify({"created": created})

    return app


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        g.db = sqlite3.connect(DATABASE)
        g.db.row_factory = sqlite3.Row
    return g.db


class ApiPrefixMiddleware:
    def __init__(self, app):
        self.app = app

    def __call__(self, environ, start_response):
        path = environ.get("PATH_INFO", "")
        if path and not path.startswith("/api"):
            environ["PATH_INFO"] = f"/api{path}"
        return self.app(environ, start_response)


def init_db() -> None:
    db = get_db()
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS clients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            phone TEXT NOT NULL,
            email TEXT DEFAULT '',
            plan TEXT NOT NULL,
            monthly_fee REAL NOT NULL DEFAULT 0,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS payments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            client_id INTEGER NOT NULL,
            amount REAL NOT NULL,
            payment_date TEXT NOT NULL,
            period TEXT NOT NULL,
            method TEXT NOT NULL DEFAULT 'efectivo',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (client_id) REFERENCES clients (id)
        );

        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            event_date TEXT NOT NULL,
            notes TEXT DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        """
    )

    count = db.execute("SELECT COUNT(*) AS total FROM clients").fetchone()["total"]
    if count == 0:
        seed_demo_data(db)
    db.commit()


def seed_demo_data(db: sqlite3.Connection) -> None:
    clients = [
        ("Ana Martinez", "555-120-3301", "ana@example.com", "Familiar", 950),
        ("Carlos Rivera", "555-820-1170", "carlos@example.com", "Individual", 620),
        ("Lucia Gomez", "555-442-9011", "lucia@example.com", "Natacion infantil", 780),
        ("Miriam Torres", "555-991-2381", "miriam@example.com", "Adulto mayor", 520),
        ("Roberto Silva", "555-710-8832", "roberto@example.com", "Familiar", 950),
    ]
    db.executemany(
        """
        INSERT INTO clients (name, phone, email, plan, monthly_fee, active)
        VALUES (?, ?, ?, ?, ?, 1)
        """,
        clients,
    )

    today = date.today()
    period = today.strftime("%Y-%m")
    db.executemany(
        """
        INSERT INTO payments (client_id, amount, payment_date, period, method)
        VALUES (?, ?, ?, ?, ?)
        """,
        [
            (1, 950, today.replace(day=min(today.day, 10)).isoformat(), period, "transferencia"),
            (3, 780, today.replace(day=min(today.day, 12)).isoformat(), period, "tarjeta"),
        ],
    )
    db.executemany(
        "INSERT INTO events (title, event_date, notes) VALUES (?, ?, ?)",
        [
            ("Clase abierta", today.replace(day=min(today.day, 20)).isoformat(), "Invitar clientes nuevos"),
            ("Mantenimiento de filtros", today.replace(day=min(today.day, 25)).isoformat(), "Cerrar carril 1"),
        ],
    )


def get_clients_with_status(today: date) -> list[dict]:
    db = get_db()
    period = today.strftime("%Y-%m")
    rows = db.execute(
        """
        SELECT
            clients.*,
            payments.id AS payment_id,
            payments.payment_date AS last_payment_date,
            payments.amount AS paid_amount
        FROM clients
        LEFT JOIN payments
            ON payments.client_id = clients.id
            AND payments.period = ?
        WHERE clients.active = 1
        ORDER BY clients.name ASC
        """,
        (period,),
    ).fetchall()

    return [serialize_client(row, today) for row in rows]


def serialize_client(row: sqlite3.Row, today: date) -> dict:
    has_payment = row["payment_id"] is not None
    if has_payment:
        status = "pagado"
        label = "Pagado"
    elif today.day > 15:
        status = "vencido"
        label = "Vencido"
    else:
        status = "por_pagar"
        label = "Por pagar"

    return {
        "id": row["id"],
        "name": row["name"],
        "phone": row["phone"],
        "email": row["email"],
        "plan": row["plan"],
        "monthly_fee": row["monthly_fee"],
        "payment_status": status,
        "payment_status_label": label,
        "last_payment_date": row["last_payment_date"],
        "paid_amount": row["paid_amount"],
        "cut_day": 1,
        "due_day": 15,
    }


def parse_iso_date(value: str) -> date:
    return datetime.strptime(value, "%Y-%m-%d").date()


def get_today() -> date:
    override = os.getenv("URUETA_TODAY")
    if override:
        return parse_iso_date(override)
    return date.today()


def normalize_header(value) -> str:
    return str(value or "").strip().lower().replace(" ", "_")


def clean_cell(value) -> str:
    return str(value or "").strip()


app = create_app()


if __name__ == "__main__":
    app.run(debug=True, port=5000)
