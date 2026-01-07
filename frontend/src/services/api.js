import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Auth API
export const authAPI = {
  login: (username, password) => api.post('/auth/login', { username, password }),
  register: (username, password) => api.post('/auth/register', { username, password }),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/auth/me')
};

// Files API
export const filesAPI = {
  getAll: () => api.get('/files'),
  getById: (id) => api.get(`/files/${id}`),
  upload: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/files/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    });
  },
  update: (id, content) => api.put(`/files/${id}`, { content }),
  delete: (id) => api.delete(`/files/${id}`),
  download: (id) => api.get(`/files/${id}/download`, { responseType: 'blob' }),
  lock: (id) => api.post(`/files/${id}/lock`),
  unlock: (id) => api.post(`/files/${id}/unlock`)
};

// Share API
export const shareAPI = {
  share: (fileId, username) => api.post(`/files/${fileId}/share`, { username }),
  unshare: (fileId, userId) => api.post(`/files/${fileId}/unshare`, { userId }),
  getSharedUsers: (fileId) => api.get(`/files/${fileId}/shared-users`)
};

// Users API
export const usersAPI = {
  search: (query) => api.get(`/users/search?q=${encodeURIComponent(query)}`)
};

export default api;
