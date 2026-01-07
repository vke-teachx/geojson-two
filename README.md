# GeoJSON Editor

A full-stack web application for editing and sharing GeoJSON files, similar to Google Docs.

## Features

- **User Authentication**: Register and login with session persistence
- **File Management**: Upload, edit, download, and delete GeoJSON files
- **File Sharing**: Share files with other users by username
- **File Locking**: Lock files during editing to prevent conflicts
- **GeoJSON Validation**: Validates file content (not just extension)
- **Live Map Preview**: See your GeoJSON on an interactive map
- **Code Editor**: Edit GeoJSON with Monaco Editor (VS Code's editor)
- **Split View**: View code and map side by side

## Getting Started

### Prerequisites

- Node.js 16 or higher
- npm

### Running the Application

```bash
npm run start
```

This single command will:
1. Install all dependencies (backend and frontend)
2. Start the backend server on port 3001
3. Start the frontend on port 3000
4. Print the website URL

**Website URL**: http://localhost:3000

### Demo Accounts

The application is pre-configured with two demo users:

| Username | Password |
|----------|----------|
| John Tester | development |
| Jane Tester | development |

## Project Structure

```
├── backend/
│   ├── server.js           # Express server with all API routes
│   ├── supabase.js         # Draft code for Supabase integration
│   └── data/               # Local file storage (dev only)
│       ├── users.json      # User data
│       ├── files_meta.json # File metadata
│       └── files/          # GeoJSON files
├── frontend/
│   ├── public/
│   └── src/
│       ├── components/     # Reusable React components
│       ├── contexts/       # React context providers
│       ├── pages/          # Page components
│       └── services/       # API service functions
└── package.json            # Root package with start script
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `GET /api/auth/me` - Get current user

### Files
- `GET /api/files` - List all accessible files
- `POST /api/files/upload` - Upload GeoJSON file
- `GET /api/files/:id` - Get file details and content
- `PUT /api/files/:id` - Update file content
- `DELETE /api/files/:id` - Delete file
- `GET /api/files/:id/download` - Download file
- `POST /api/files/:id/lock` - Lock file for editing
- `POST /api/files/:id/unlock` - Unlock file

### Sharing
- `POST /api/files/:id/share` - Share file with user
- `POST /api/files/:id/unshare` - Remove user from shared list
- `GET /api/files/:id/shared-users` - Get list of shared users

### Users
- `GET /api/users/search?q=query` - Search users by username

## Supabase Integration (Production)

The `backend/supabase.js` file contains draft code for connecting to Supabase in production:

1. Create a Supabase project at https://supabase.com
2. Set environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
3. Create tables using the SQL in the supabase.js file
4. Create a storage bucket named `geojson-files`
5. Replace local file operations with Supabase functions

## Technologies Used

- **Frontend**: React, React Router, Monaco Editor, Leaflet/React-Leaflet, Axios, Lucide Icons
- **Backend**: Node.js, Express, bcryptjs, express-session, multer
- **Storage**: Local filesystem (dev), Supabase (production-ready)
