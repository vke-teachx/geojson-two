import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { filesAPI, shareAPI, usersAPI } from '../services/api';
import {
  MapPin,
  Upload,
  FileJson,
  Share2,
  Download,
  Trash2,
  LogOut,
  Search,
  Clock,
  User,
  Users,
  X,
  Lock,
  MoreVertical,
  FolderOpen,
  Plus
} from 'lucide-react';
import './Dashboard.css';

const Dashboard = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareUsername, setShareUsername] = useState('');
  const [shareSearchResults, setShareSearchResults] = useState([]);
  const [sharedUsers, setSharedUsers] = useState([]);
  const [shareError, setShareError] = useState('');
  const [shareLoading, setShareLoading] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState(null);

  useEffect(() => {
    loadFiles();
  }, []);

  useEffect(() => {
    const searchUsers = async () => {
      if (shareUsername.length >= 2) {
        try {
          const response = await usersAPI.search(shareUsername);
          setShareSearchResults(response.data);
        } catch (err) {
          setShareSearchResults([]);
        }
      } else {
        setShareSearchResults([]);
      }
    };

    const debounce = setTimeout(searchUsers, 300);
    return () => clearTimeout(debounce);
  }, [shareUsername]);

  const loadFiles = async () => {
    try {
      setLoading(true);
      const response = await filesAPI.getAll();
      setFiles(response.data);
    } catch (err) {
      setError('Failed to load files');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Check file extension
    if (!file.name.toLowerCase().endsWith('.geojson') && !file.name.toLowerCase().endsWith('.json')) {
      setError('Please upload a .geojson or .json file');
      return;
    }

    setUploading(true);
    setError('');

    try {
      await filesAPI.upload(file);
      await loadFiles();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to upload file');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDelete = async (fileId) => {
    if (!window.confirm('Are you sure you want to delete this file?')) return;

    try {
      await filesAPI.delete(fileId);
      await loadFiles();
      setActiveDropdown(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete file');
    }
  };

  const handleDownload = async (file) => {
    try {
      const response = await filesAPI.download(file.id);
      const blob = new Blob([response.data], { type: 'application/geo+json' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      setActiveDropdown(null);
    } catch (err) {
      setError('Failed to download file');
    }
  };

  const openShareModal = async (file) => {
    setSelectedFile(file);
    setShowShareModal(true);
    setShareUsername('');
    setShareSearchResults([]);
    setShareError('');

    try {
      const response = await shareAPI.getSharedUsers(file.id);
      setSharedUsers(response.data);
    } catch (err) {
      setSharedUsers([]);
    }
    setActiveDropdown(null);
  };

  const handleShare = async (username) => {
    if (!selectedFile) return;

    setShareLoading(true);
    setShareError('');

    try {
      await shareAPI.share(selectedFile.id, username);
      const response = await shareAPI.getSharedUsers(selectedFile.id);
      setSharedUsers(response.data);
      setShareUsername('');
      setShareSearchResults([]);
    } catch (err) {
      setShareError(err.response?.data?.error || 'Failed to share file');
    } finally {
      setShareLoading(false);
    }
  };

  const handleUnshare = async (userId) => {
    if (!selectedFile) return;

    try {
      await shareAPI.unshare(selectedFile.id, userId);
      const response = await shareAPI.getSharedUsers(selectedFile.id);
      setSharedUsers(response.data);
    } catch (err) {
      setShareError(err.response?.data?.error || 'Failed to remove user');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const filteredFiles = files.filter(file =>
    file.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="dashboard">
      {/* Header */}
      <header className="dashboard-header">
        <div className="header-left">
          <div className="logo">
            <MapPin size={24} />
            <span>GeoJSON Editor</span>
          </div>
        </div>

        <div className="header-center">
          <div className="search-box">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search files..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="header-right">
          <div className="user-menu">
            <User size={18} />
            <span>{user?.username}</span>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={handleLogout} title="Sign out">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="dashboard-main">
        <div className="dashboard-content">
          {/* Actions Bar */}
          <div className="actions-bar">
            <h2>
              <FolderOpen size={24} />
              My Files
            </h2>
            <div className="actions">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                accept=".geojson,.json"
                style={{ display: 'none' }}
              />
              <button
                className="btn btn-primary"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                {uploading ? (
                  <>
                    <span className="btn-spinner"></span>
                    Uploading...
                  </>
                ) : (
                  <>
                    <Plus size={18} />
                    Upload GeoJSON
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="dashboard-error animate-slide-up">
              {error}
              <button onClick={() => setError('')}>
                <X size={16} />
              </button>
            </div>
          )}

          {/* Files Grid */}
          {loading ? (
            <div className="loading-state">
              <div className="loading-spinner"></div>
              <p>Loading files...</p>
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <FileJson size={48} />
              </div>
              <h3>No files yet</h3>
              <p>Upload your first GeoJSON file to get started</p>
              <button
                className="btn btn-primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={18} />
                Upload GeoJSON
              </button>
            </div>
          ) : (
            <div className="files-grid">
              {filteredFiles.map((file) => (
                <div
                  key={file.id}
                  className={`file-card ${file.lockedBy ? 'locked' : ''}`}
                >
                  <div
                    className="file-card-main"
                    onClick={() => navigate(`/editor/${file.id}`)}
                  >
                    <div className="file-icon">
                      <FileJson size={32} />
                      {file.lockedBy && (
                        <div className="lock-badge" title={`Locked by ${file.lockedByName || 'user'}`}>
                          <Lock size={12} />
                        </div>
                      )}
                    </div>
                    <div className="file-info">
                      <h3 className="file-name" title={file.name}>{file.name}</h3>
                      <div className="file-meta">
                        <span className="file-owner">
                          {file.isOwner ? (
                            <><User size={12} /> You</>
                          ) : (
                            <><Users size={12} /> {file.ownerName}</>
                          )}
                        </span>
                        <span className="file-date">
                          <Clock size={12} /> {formatDate(file.updatedAt)}
                        </span>
                      </div>
                      {!file.isOwner && (
                        <span className="badge badge-primary">Shared with you</span>
                      )}
                    </div>
                  </div>

                  <div className="file-actions">
                    <button
                      className="btn btn-ghost btn-icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveDropdown(activeDropdown === file.id ? null : file.id);
                      }}
                    >
                      <MoreVertical size={18} />
                    </button>

                    {activeDropdown === file.id && (
                      <div className="dropdown-menu animate-fade-in">
                        <button onClick={() => handleDownload(file)}>
                          <Download size={16} />
                          Download
                        </button>
                        {file.isOwner && (
                          <>
                            <button onClick={() => openShareModal(file)}>
                              <Share2 size={16} />
                              Share
                            </button>
                            <button className="danger" onClick={() => handleDelete(file.id)}>
                              <Trash2 size={16} />
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Share Modal */}
      {showShareModal && selectedFile && (
        <div className="modal-overlay" onClick={() => setShowShareModal(false)}>
          <div className="modal animate-slide-up" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Share "{selectedFile.name}"</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setShowShareModal(false)}>
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              {shareError && (
                <div className="share-error">
                  {shareError}
                </div>
              )}

              <div className="share-input-wrapper">
                <input
                  type="text"
                  className="input"
                  placeholder="Search users by username..."
                  value={shareUsername}
                  onChange={(e) => setShareUsername(e.target.value)}
                />
                {shareSearchResults.length > 0 && (
                  <div className="share-search-results">
                    {shareSearchResults.map((searchUser) => (
                      <button
                        key={searchUser.id}
                        className="share-search-item"
                        onClick={() => handleShare(searchUser.username)}
                        disabled={shareLoading}
                      >
                        <User size={16} />
                        {searchUser.username}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="shared-users-section">
                <h3>Shared with</h3>
                {sharedUsers.length === 0 ? (
                  <p className="no-shared-users">Not shared with anyone yet</p>
                ) : (
                  <div className="shared-users-list">
                    {sharedUsers.map((sharedUser) => (
                      <div key={sharedUser.id} className="shared-user-item">
                        <div className="shared-user-info">
                          <User size={16} />
                          <span>{sharedUser.username}</span>
                        </div>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleUnshare(sharedUser.id)}
                        >
                          <X size={14} />
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Click outside to close dropdown */}
      {activeDropdown && (
        <div
          className="dropdown-backdrop"
          onClick={() => setActiveDropdown(null)}
        />
      )}
    </div>
  );
};

export default Dashboard;
