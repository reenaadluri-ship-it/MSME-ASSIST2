# MSMEAssist Module 1

Full-stack MSME data management with an HTML client, Express REST API, MongoDB/Mongoose persistence, bcrypt password hashing, and HTTP-only cookie authentication.

## Setup

1. Install Node.js 18+ and MongoDB locally, or create a MongoDB Atlas database.
2. Install dependencies:

```powershell
npm install
```

3. Copy `.env.example` to `.env` and set a strong `JWT_SECRET`. For local MongoDB, the default URI is `mongodb://127.0.0.1:27017/newdb`.
4. Start the application:

```powershell
npm start
```

5. Open `http://localhost:5000`.

The browser must use the server URL, not `file:///.../index.html`, because the frontend calls the Express API.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Create a business and authenticated session |
| POST | `/api/auth/login` | Authenticate a business |
| POST | `/api/auth/logout` | Clear the HTTP-only auth cookie |
| GET | `/api/auth/me` | Restore the current session |
| GET | `/api/business/profile` | Read the authenticated business profile |
| PUT | `/api/business/profile` | Update the authenticated business profile |
| GET | `/api/sustainability` | List the user's monthly records newest first |
| POST | `/api/sustainability` | Create a monthly record |
| GET | `/api/sustainability/:id` | Read one owned record |
| PUT | `/api/sustainability/:id` | Update one owned record |
| DELETE | `/api/sustainability/:id` | Delete one owned record |

## Data and security

- `businesses` stores profile data and a bcrypt password hash.
- `sustainabilityrecords` stores structured monthly data linked by `businessId`.
- A unique compound index on `businessId`, `reportingMonth`, and `reportingYear` prevents duplicate monthly submissions.
- Protected routes derive identity from the HTTP-only `msme_token` cookie, never from a client-supplied business ID.
- No application data or authentication state is stored in `localStorage` or `sessionStorage`.

## Test flow

Register a business, confirm the dashboard loads, create September 2026, create October 2026, verify both appear under History, edit October, log out, log back in, and refresh. With MongoDB running, both monthly records remain persisted between sessions.
