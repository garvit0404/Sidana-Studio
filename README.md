# Sidana Studios – Face Recognition Event Photo System

## Features
- **Admin Dashboard**: Create events and upload photos (background processing).
- **Face Recognition**: Automatic face detection and embedding extraction using `face-api.js`.
- **Private Gallery**: Users see ONLY photos where their face is detected.
- **OTP Auth**: Phone-based OTP login (mocked locally).
- **Optimized Storage**: Generates thumbnails and previews for fast loading.

## Prerequisites
- Node.js (v18+)
- MongoDB (Running on localhost:27017)
- Redis (Running on localhost:6379)

## Setup

### 1. Backend
```bash
cd backend
npm install
node seed.js # Create admin user (+919999999999)
npm run dev
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

## Local Development Mock
- **Admin Login**: Use phone number `+919999999999` and any 6-digit OTP (check backend console for the OTP).
- **User Login**: Use any phone number and any 6-digit OTP.
- **Models**: Face recognition models are pre-downloaded in `backend/src/models/face-api/`.

## Architecture
- **Backend**: Node.js, Express, MongoDB, BullMQ, Redis, Sharp, Face-api.js.
- **Frontend**: Next.js 14, Tailwind CSS, Framer Motion, Axios.
