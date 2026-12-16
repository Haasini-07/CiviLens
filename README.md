# CiviLens – Full-stack prototype

CiviLens is a demonstrative citizen-government service prototype with separate RTI and grievance workflows, citizen and government roles, AI-assisted drafting, department recommendations, synthetic transparency metrics, deadlines, document uploads, activity history and a WebSocket event channel.

> **Important demo limitation:** submissions are stored only in this local CiviLens database. They are not filed with an Indian public authority, and demo departments/officers/metrics are fictional. The 30-day RTI and 21-day grievance timers are prototype targets, not legal determinations. Actual RTI deadlines, exemptions, transfers, fees, appeals and grievance timelines depend on the applicable law and authority. Verify official filing routes and current rules before relying on them.

## Run on Windows

1. Install Docker Desktop and start it.
2. Extract this folder. Open PowerShell in the extracted `civilens-prototype` folder.
3. Run:

   ```powershell
   docker compose up --build
   ```

4. Open the frontend at http://localhost:5173. API docs: http://localhost:8000/docs. Health: http://localhost:8000/api/health.
5. Stop with `Ctrl+C`, or run `docker compose down`. Data persists in Docker volumes. To erase demo database and uploaded files, run `docker compose down -v`.

The first startup installs frontend packages and builds the backend image, so it may take a few minutes.

## Demo logins

| Role | Email | Password |
|---|---|---|
| Citizen | citizen@civilens.demo | Citizen@123 |
| Department Officer | officer@civilens.demo | Officer@123 |
| Super Administrator | admin@civilens.demo | Admin@123 |

Government users are seeded by the backend. Public registration creates citizen accounts only.

## Main workflow

1. Sign in as the citizen. Select RTI or Grievance yourself.
2. Describe the issue, request an advisory department recommendation, generate/edit a draft, optionally save it, then submit to the simulated workflow.
3. Sign in as the administrator to view requests and assign requests to the seeded department officer.
4. Sign in as the officer to update request status and add remarks. The citizen view refreshes automatically via periodic refresh and receives WebSocket update events.
5. Upload acknowledgement or supporting documents from the citizen request detail. Authorized department staff can access records belonging to their department.

## Optional LLM configuration

The application works without an API key using local draft templates and keyword-based department suggestions. To enable OpenAI-compatible chat completions, edit the backend environment in `docker-compose.yml` and add `LLM_API_KEY` and optionally `LLM_MODEL` under the backend `environment` section, then restart with `docker compose up -d --build backend`. Never put an API key in frontend files.

## Stack

- React + TypeScript + Vite + Tailwind CSS
- Python + FastAPI + SQLAlchemy
- PostgreSQL 16
- JWT authentication and role checks
- WebSocket event endpoint plus dashboard refresh
- Docker Compose

## Prototype limitations / next hardening steps

- Database tables are created automatically for the demo; add Alembic migrations before evolving production schema.
- Configure a strong unique secret, HTTPS, secure cookie/session strategy, rate limiting, CSRF protections where applicable, malware scanning, file type allowlists, storage encryption, backups and operational monitoring before deployment.
- The included seeded demo officer is attached to the first sample department. Create additional officers through a protected admin provisioning workflow before multi-department testing.
- AI department suggestions use transparent keyword heuristics unless an LLM is configured; they are not verified PIO/jurisdiction records.
- PDF generation, voice transcription, actual map selection, multilingual translation, email/SMS delivery, statutory RTI calculations and external government integrations are not implemented in this starter package.
- Grievance response is modelled as a status update and officer remark; a dedicated response/document workflow can be expanded.
- The app is a functional prototype, not a production-ready government system.
