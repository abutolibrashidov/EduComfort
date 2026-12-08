# EduComfort

```
backend-node/  Node.js + Express + Knex (PostgreSQL yoki SQLite)
frontend/      React + Vite
```

## Backend

```powershell
cd backend-node
npm install
copy .env.example .env      # DATABASE_URL va SECRET_KEY ni to'ldiring
npm run dev                 # http://localhost:8000
```

Batafsil: [backend-node/README.md](backend-node/README.md), Railway'ga joylash: [backend-node/DEPLOY_RAILWAY.md](backend-node/DEPLOY_RAILWAY.md).

## Frontend

```powershell
cd frontend
npm install
echo VITE_API_URL=http://localhost:8000 > .env.development
npm run dev
```

http://localhost:5173
