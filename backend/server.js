const express = require('express');
const cors = require('cors');
const session = require('express-session');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = 3001;

// Create data directories if they don't exist
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const FILES_DIR = path.join(DATA_DIR, 'files');
const FILES_META_FILE = path.join(DATA_DIR, 'files_meta.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(FILES_DIR)) fs.mkdirSync(FILES_DIR, { recursive: true });

// Initialize default users
const initializeUsers = () => {
  if (!fs.existsSync(USERS_FILE)) {
    const defaultUsers = [
      {
        id: uuidv4(),
        username: 'John Tester',
        password: bcrypt.hashSync('development', 10),
        createdAt: new Date().toISOString()
      },
      {
        id: uuidv4(),
        username: 'Jane Tester',
        password: bcrypt.hashSync('development', 10),
        createdAt: new Date().toISOString()
      }
    ];
    fs.writeFileSync(USERS_FILE, JSON.stringify(defaultUsers, null, 2));
    console.log('Default users created: John Tester, Jane Tester (password: development)');
  }
};

const initializeFilesMeta = () => {
  if (!fs.existsSync(FILES_META_FILE)) {
    fs.writeFileSync(FILES_META_FILE, JSON.stringify([], null, 2));
  }
};

initializeUsers();
initializeFilesMeta();

// Helper functions
const getUsers = () => JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8'));
const saveUsers = (users) => fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
const getFilesMeta = () => JSON.parse(fs.readFileSync(FILES_META_FILE, 'utf-8'));
const saveFilesMeta = (files) => fs.writeFileSync(FILES_META_FILE, JSON.stringify(files, null, 2));

// Middleware
app.use(cors({
  origin: 'http://localhost:3000',
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use(session({
  secret: 'geojson-editor-secret-key-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false,
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  }
}));

// Multer setup for file uploads
const storage = multer.memoryStorage();
const upload = multer({ storage });

// Auth middleware
const requireAuth = (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
};

// Validate GeoJSON content
const isValidGeoJSON = (content) => {
  try {
    const parsed = typeof content === 'string' ? JSON.parse(content) : content;
    
    // Check for valid GeoJSON types
    const validTypes = [
      'Point', 'MultiPoint', 'LineString', 'MultiLineString',
      'Polygon', 'MultiPolygon', 'GeometryCollection',
      'Feature', 'FeatureCollection'
    ];
    
    if (!parsed.type || !validTypes.includes(parsed.type)) {
      return false;
    }
    
    // Additional validation for specific types
    if (parsed.type === 'Feature') {
      if (!('geometry' in parsed) || !('properties' in parsed)) {
        return false;
      }
    }
    
    if (parsed.type === 'FeatureCollection') {
      if (!Array.isArray(parsed.features)) {
        return false;
      }
    }
    
    return true;
  } catch (e) {
    return false;
  }
};

// Auth routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }
    
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    
    const users = getUsers();
    const existingUser = users.find(u => u.username.toLowerCase() === username.toLowerCase());
    
    if (existingUser) {
      return res.status(400).json({ error: 'Username already exists' });
    }
    
    const newUser = {
      id: uuidv4(),
      username,
      password: bcrypt.hashSync(password, 10),
      createdAt: new Date().toISOString()
    };
    
    users.push(newUser);
    saveUsers(users);
    
    req.session.userId = newUser.id;
    
    res.json({ user: { id: newUser.id, username: newUser.username } });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    const users = getUsers();
    const user = users.find(u => u.username.toLowerCase() === username.toLowerCase());
    
    if (!user || !bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    req.session.userId = user.id;
    
    res.json({ user: { id: user.id, username: user.username } });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy();
  res.json({ message: 'Logged out' });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  
  const users = getUsers();
  const user = users.find(u => u.id === req.session.userId);
  
  if (!user) {
    return res.status(401).json({ error: 'User not found' });
  }
  
  res.json({ user: { id: user.id, username: user.username } });
});

// File routes
app.get('/api/files', requireAuth, (req, res) => {
  try {
    const files = getFilesMeta();
    const userFiles = files.filter(f => 
      f.ownerId === req.session.userId || 
      f.sharedWith.includes(req.session.userId)
    );
    
    const users = getUsers();
    const filesWithOwner = userFiles.map(f => ({
      ...f,
      ownerName: users.find(u => u.id === f.ownerId)?.username || 'Unknown',
      isOwner: f.ownerId === req.session.userId
    }));
    
    res.json(filesWithOwner);
  } catch (error) {
    console.error('Get files error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/files/upload', requireAuth, upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const content = req.file.buffer.toString('utf-8');
    
    if (!isValidGeoJSON(content)) {
      return res.status(400).json({ error: 'Invalid GeoJSON file. Please upload a valid GeoJSON file.' });
    }
    
    const fileId = uuidv4();
    const fileName = req.file.originalname || 'untitled.geojson';
    
    // Save file content
    fs.writeFileSync(path.join(FILES_DIR, `${fileId}.geojson`), content);
    
    // Save file metadata
    const files = getFilesMeta();
    const fileMeta = {
      id: fileId,
      name: fileName,
      ownerId: req.session.userId,
      sharedWith: [],
      lockedBy: null,
      lockedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    
    files.push(fileMeta);
    saveFilesMeta(files);
    
    const users = getUsers();
    res.json({
      ...fileMeta,
      ownerName: users.find(u => u.id === req.session.userId)?.username || 'Unknown',
      isOwner: true
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/files/:id', requireAuth, (req, res) => {
  try {
    const files = getFilesMeta();
    const file = files.find(f => f.id === req.params.id);
    
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    if (file.ownerId !== req.session.userId && !file.sharedWith.includes(req.session.userId)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    const content = fs.readFileSync(path.join(FILES_DIR, `${file.id}.geojson`), 'utf-8');
    const users = getUsers();
    
    res.json({
      ...file,
      content: JSON.parse(content),
      ownerName: users.find(u => u.id === file.ownerId)?.username || 'Unknown',
      isOwner: file.ownerId === req.session.userId,
      lockedByName: file.lockedBy ? users.find(u => u.id === file.lockedBy)?.username : null
    });
  } catch (error) {
    console.error('Get file error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/files/:id/lock', requireAuth, (req, res) => {
  try {
    const files = getFilesMeta();
    const fileIndex = files.findIndex(f => f.id === req.params.id);
    
    if (fileIndex === -1) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    const file = files[fileIndex];
    
    if (file.ownerId !== req.session.userId && !file.sharedWith.includes(req.session.userId)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    if (file.lockedBy && file.lockedBy !== req.session.userId) {
      const users = getUsers();
      const lockedByUser = users.find(u => u.id === file.lockedBy);
      return res.status(423).json({ 
        error: `File is locked by ${lockedByUser?.username || 'another user'}` 
      });
    }
    
    files[fileIndex].lockedBy = req.session.userId;
    files[fileIndex].lockedAt = new Date().toISOString();
    saveFilesMeta(files);
    
    res.json({ message: 'File locked successfully' });
  } catch (error) {
    console.error('Lock file error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/files/:id/unlock', requireAuth, (req, res) => {
  try {
    const files = getFilesMeta();
    const fileIndex = files.findIndex(f => f.id === req.params.id);
    
    if (fileIndex === -1) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    const file = files[fileIndex];
    
    if (file.lockedBy !== req.session.userId) {
      return res.status(403).json({ error: 'You cannot unlock this file' });
    }
    
    files[fileIndex].lockedBy = null;
    files[fileIndex].lockedAt = null;
    saveFilesMeta(files);
    
    res.json({ message: 'File unlocked successfully' });
  } catch (error) {
    console.error('Unlock file error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.put('/api/files/:id', requireAuth, (req, res) => {
  try {
    const { content } = req.body;
    
    if (!isValidGeoJSON(content)) {
      return res.status(400).json({ error: 'Invalid GeoJSON content' });
    }
    
    const files = getFilesMeta();
    const fileIndex = files.findIndex(f => f.id === req.params.id);
    
    if (fileIndex === -1) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    const file = files[fileIndex];
    
    if (file.ownerId !== req.session.userId && !file.sharedWith.includes(req.session.userId)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    if (file.lockedBy && file.lockedBy !== req.session.userId) {
      return res.status(423).json({ error: 'File is locked by another user' });
    }
    
    // Save file content
    fs.writeFileSync(
      path.join(FILES_DIR, `${file.id}.geojson`), 
      JSON.stringify(content, null, 2)
    );
    
    // Update metadata
    files[fileIndex].updatedAt = new Date().toISOString();
    files[fileIndex].lockedBy = null;
    files[fileIndex].lockedAt = null;
    saveFilesMeta(files);
    
    res.json({ message: 'File saved successfully' });
  } catch (error) {
    console.error('Update file error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.delete('/api/files/:id', requireAuth, (req, res) => {
  try {
    const files = getFilesMeta();
    const fileIndex = files.findIndex(f => f.id === req.params.id);
    
    if (fileIndex === -1) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    const file = files[fileIndex];
    
    if (file.ownerId !== req.session.userId) {
      return res.status(403).json({ error: 'Only the owner can delete this file' });
    }
    
    // Delete file
    const filePath = path.join(FILES_DIR, `${file.id}.geojson`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    
    // Remove from metadata
    files.splice(fileIndex, 1);
    saveFilesMeta(files);
    
    res.json({ message: 'File deleted successfully' });
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/files/:id/download', requireAuth, (req, res) => {
  try {
    const files = getFilesMeta();
    const file = files.find(f => f.id === req.params.id);
    
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    if (file.ownerId !== req.session.userId && !file.sharedWith.includes(req.session.userId)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    const content = fs.readFileSync(path.join(FILES_DIR, `${file.id}.geojson`), 'utf-8');
    
    res.setHeader('Content-Type', 'application/geo+json');
    res.setHeader('Content-Disposition', `attachment; filename="${file.name}"`);
    res.send(content);
  } catch (error) {
    console.error('Download error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Share routes
app.post('/api/files/:id/share', requireAuth, (req, res) => {
  try {
    const { username } = req.body;
    
    if (!username) {
      return res.status(400).json({ error: 'Username is required' });
    }
    
    const users = getUsers();
    const targetUser = users.find(u => u.username.toLowerCase() === username.toLowerCase());
    
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    if (targetUser.id === req.session.userId) {
      return res.status(400).json({ error: 'Cannot share with yourself' });
    }
    
    const files = getFilesMeta();
    const fileIndex = files.findIndex(f => f.id === req.params.id);
    
    if (fileIndex === -1) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    const file = files[fileIndex];
    
    if (file.ownerId !== req.session.userId) {
      return res.status(403).json({ error: 'Only the owner can share this file' });
    }
    
    if (file.sharedWith.includes(targetUser.id)) {
      return res.status(400).json({ error: 'File is already shared with this user' });
    }
    
    files[fileIndex].sharedWith.push(targetUser.id);
    saveFilesMeta(files);
    
    res.json({ message: `File shared with ${targetUser.username}` });
  } catch (error) {
    console.error('Share error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/files/:id/unshare', requireAuth, (req, res) => {
  try {
    const { userId } = req.body;
    
    const files = getFilesMeta();
    const fileIndex = files.findIndex(f => f.id === req.params.id);
    
    if (fileIndex === -1) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    const file = files[fileIndex];
    
    if (file.ownerId !== req.session.userId) {
      return res.status(403).json({ error: 'Only the owner can manage sharing' });
    }
    
    files[fileIndex].sharedWith = file.sharedWith.filter(id => id !== userId);
    saveFilesMeta(files);
    
    res.json({ message: 'User removed from shared list' });
  } catch (error) {
    console.error('Unshare error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/files/:id/shared-users', requireAuth, (req, res) => {
  try {
    const files = getFilesMeta();
    const file = files.find(f => f.id === req.params.id);
    
    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    if (file.ownerId !== req.session.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    const users = getUsers();
    const sharedUsers = file.sharedWith.map(userId => {
      const user = users.find(u => u.id === userId);
      return user ? { id: user.id, username: user.username } : null;
    }).filter(Boolean);
    
    res.json(sharedUsers);
  } catch (error) {
    console.error('Get shared users error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Search users for sharing
app.get('/api/users/search', requireAuth, (req, res) => {
  try {
    const { q } = req.query;
    
    if (!q || q.length < 2) {
      return res.json([]);
    }
    
    const users = getUsers();
    const matchingUsers = users
      .filter(u => 
        u.id !== req.session.userId && 
        u.username.toLowerCase().includes(q.toLowerCase())
      )
      .map(u => ({ id: u.id, username: u.username }))
      .slice(0, 10);
    
    res.json(matchingUsers);
  } catch (error) {
    console.error('Search users error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

app.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
  console.log('');
  console.log('Default users:');
  console.log('  - Username: John Tester, Password: development');
  console.log('  - Username: Jane Tester, Password: development');
});
