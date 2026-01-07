import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { filesAPI } from '../services/api';
import MonacoEditor from '@monaco-editor/react';
import { MapContainer, TileLayer, GeoJSON, useMap } from 'react-leaflet';
import {
  ArrowLeft,
  Edit,
  Save,
  X,
  Download,
  Lock,
  Unlock,
  RefreshCw,
  Code,
  Map,
  Columns,
  AlertCircle,
  CheckCircle,
  Loader
} from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';
import '@geoman-io/leaflet-geoman-free';
import './Editor.css';

// Fix for Leaflet default marker icons
import L from 'leaflet';
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

// Component to fit bounds to GeoJSON
const FitBounds = ({ geojson }) => {
  const map = useMap();

  useEffect(() => {
    if (geojson && geojson.type) {
      try {
        const geoJsonLayer = L.geoJSON(geojson);
        const bounds = geoJsonLayer.getBounds();
        if (bounds.isValid()) {
          map.fitBounds(bounds, { padding: [50, 50] });
        }
      } catch (e) {
        console.error('Error fitting bounds:', e);
      }
    }
  }, [geojson, map]);

  return null;
};

// Component to handle map resize on view mode change
const MapResizeHandler = ({ viewMode }) => {
  const map = useMap();

  useEffect(() => {
    // Delay to allow DOM to update
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 100);
    return () => clearTimeout(timer);
  }, [viewMode, map]);

  return null;
};

// Component for Geoman editing controls
const GeomanControls = ({ onUpdate, parsedGeoJSON, layerRefs }) => {
  const map = useMap();

  useEffect(() => {
    // Add controls
    map.pm.addControls({
      position: 'topleft',
      drawMarker: true,
      drawCircleMarker: false,
      drawPolyline: true,
      drawRectangle: false,
      drawPolygon: true,
      drawCircle: false,
      editMode: true,
      dragMode: true,
      cutPolygon: false,
      removalMode: true,
    });

    // Function to find layer index
    const findLayerIndex = (layer) => {
      for (const [index, refLayer] of Object.entries(layerRefs.current)) {
        if (refLayer === layer) return parseInt(index);
      }
      return -1;
    };

    // Listen for updates
    const handleCreate = (e) => {
      try {
        const { layer } = e;
        const geojson = layer.toGeoJSON();
        const newFeature = geojson.type === 'Feature' ? geojson : {
          type: 'Feature',
          geometry: geojson,
          properties: {}
        };

        // Add to parsedGeoJSON
        let updatedGeoJSON;
        if (parsedGeoJSON.type === 'FeatureCollection') {
          updatedGeoJSON = {
            ...parsedGeoJSON,
            features: [...parsedGeoJSON.features, newFeature]
          };
        } else {
          // Convert to FeatureCollection
          updatedGeoJSON = {
            type: 'FeatureCollection',
            features: [parsedGeoJSON, newFeature]
          };
        }

        onUpdate(updatedGeoJSON);
        // Remove the Geoman-created layer to avoid duplicate, GeoJSON will add it
        map.removeLayer(layer);
      } catch (error) {
        console.error('Error handling create:', error);
      }
    };

    const handleEdit = (e) => {
      try {
        const { layer } = e;
        const index = findLayerIndex(layer);
        if (index === -1) return;

        const newGeometry = layer.toGeoJSON();
        let updatedGeoJSON;
        if (parsedGeoJSON.type === 'FeatureCollection') {
          updatedGeoJSON = {
            ...parsedGeoJSON,
            features: parsedGeoJSON.features.map((f, i) =>
              i === index ? { ...f, geometry: newGeometry } : f
            )
          };
        } else if (parsedGeoJSON.type === 'Feature' && index === 0) {
          updatedGeoJSON = { ...parsedGeoJSON, geometry: newGeometry };
        }

        onUpdate(updatedGeoJSON);
      } catch (error) {
        console.error('Error handling edit:', error);
      }
    };

    const handleRemove = (e) => {
      try {
        const { layer } = e;
        const index = findLayerIndex(layer);
        if (index === -1) return;

        let updatedGeoJSON;
        if (parsedGeoJSON.type === 'FeatureCollection') {
          updatedGeoJSON = {
            ...parsedGeoJSON,
            features: parsedGeoJSON.features.filter((_, i) => i !== index)
          };
        } else if (parsedGeoJSON.type === 'Feature' && index === 0) {
          // Can't remove the only feature, or set to empty?
          return;
        }

        // Remove from layerRefs
        delete layerRefs.current[index];
        // Reindex remaining
        const newRefs = {};
        Object.entries(layerRefs.current).forEach(([oldIndex, lay]) => {
          const newIdx = parseInt(oldIndex) > index ? parseInt(oldIndex) - 1 : parseInt(oldIndex);
          newRefs[newIdx] = lay;
        });
        layerRefs.current = newRefs;

        onUpdate(updatedGeoJSON);
      } catch (error) {
        console.error('Error handling remove:', error);
      }
    };

    map.on('pm:create', handleCreate);
    map.on('pm:edit', handleEdit);
    map.on('pm:remove', handleRemove);
    map.on('pm:dragend', handleEdit); // Drag is a type of edit
    map.on('pm:markerdragend', handleEdit);
    map.on('pm:vertexadded', handleEdit);
    map.on('pm:vertexremoved', handleEdit);

    return () => {
      map.off('pm:create', handleCreate);
      map.off('pm:edit', handleEdit);
      map.off('pm:remove', handleRemove);
      map.off('pm:dragend', handleEdit);
      map.off('pm:markerdragend', handleEdit);
      map.off('pm:vertexadded', handleEdit);
      map.off('pm:vertexremoved', handleEdit);
      map.pm.removeControls();
    };
  }, [map, onUpdate, parsedGeoJSON, layerRefs]);

  return null;
};

const GeoJSONEditor = () => {
  const { fileId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const editorRef = useRef(null);
  const geoJsonKey = useRef(0);
  const layerRefs = useRef({}); // Store layer refs by feature index

  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [editorContent, setEditorContent] = useState('');
  const [parsedGeoJSON, setParsedGeoJSON] = useState(null);
  const [parseError, setParseError] = useState('');
  const [viewMode, setViewMode] = useState('split'); // 'code', 'map', 'split'
  const [refreshing, setRefreshing] = useState(false);

  const loadFile = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const response = await filesAPI.getById(fileId);
      setFile(response.data);
      const contentStr = JSON.stringify(response.data.content, null, 2);
      setEditorContent(contentStr);
      setParsedGeoJSON(response.data.content);
      geoJsonKey.current += 1;
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load file');
    } finally {
      setLoading(false);
    }
  }, [fileId]);

  useEffect(() => {
    loadFile();
  }, [loadFile]);

  // Parse editor content and update map
  useEffect(() => {
    if (!editorContent) return;

    try {
      const parsed = JSON.parse(editorContent);

      // Validate GeoJSON
      const validTypes = [
        'Point', 'MultiPoint', 'LineString', 'MultiLineString',
        'Polygon', 'MultiPolygon', 'GeometryCollection',
        'Feature', 'FeatureCollection'
      ];

      if (!parsed.type || !validTypes.includes(parsed.type)) {
        setParseError('Invalid GeoJSON: missing or invalid type');
        return;
      }

      setParsedGeoJSON(parsed);
      setParseError('');
      layerRefs.current = {}; // Clear layer refs
      geoJsonKey.current += 1;
    } catch (e) {
      setParseError(`JSON Error: ${e.message}`);
    }
  }, [editorContent]);

  // Function to update GeoJSON from map edits
  const updateGeoJSONFromMap = useCallback((newGeoJSON) => {
    try {
      // Update parsed
      setParsedGeoJSON(newGeoJSON);
      // Update editor content
      const contentStr = JSON.stringify(newGeoJSON, null, 2);
      setEditorContent(contentStr);
      setParseError('');
      // Increment key to refresh map layers with updated data
      geoJsonKey.current += 1;
    } catch (e) {
      console.error('Error updating from map:', e);
    }
  }, []);

  const handleEdit = async () => {
    try {
      await filesAPI.lock(fileId);
      setIsEditing(true);
      setFile(prev => ({ ...prev, lockedBy: user.id }));
      setSuccess('File locked for editing');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to lock file');
    }
  };

  const handleSave = async () => {
    if (parseError) {
      setError('Cannot save: Invalid GeoJSON');
      return;
    }

    try {
      setSaving(true);
      setError('');
      await filesAPI.update(fileId, parsedGeoJSON);
      setIsEditing(false);
      setFile(prev => ({ ...prev, lockedBy: null }));
      setSuccess('File saved successfully');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save file');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async () => {
    try {
      await filesAPI.unlock(fileId);
      setIsEditing(false);
      setFile(prev => ({ ...prev, lockedBy: null }));
      // Reload original content
      await loadFile();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to unlock file');
    }
  };

  const handleDownload = async () => {
    try {
      const response = await filesAPI.download(fileId);
      const blob = new Blob([response.data], { type: 'application/geo+json' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      setError('Failed to download file');
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadFile();
    setRefreshing(false);
  };

  const handleEditorMount = (editor) => {
    editorRef.current = editor;
  };

  const formatCode = () => {
    if (editorRef.current) {
      editorRef.current.getAction('editor.action.formatDocument').run();
    }
  };

  const isLockedByOther = file?.lockedBy && file.lockedBy !== user?.id;
  const canEdit = !isLockedByOther && !isEditing;

  // Style function for GeoJSON features
  const geoJsonStyle = (feature) => {
    return {
      color: '#3b82f6',
      weight: 2,
      opacity: 0.8,
      fillColor: '#3b82f6',
      fillOpacity: 0.2
    };
  };

  // Popup for each feature
  const onEachFeature = (feature, layer) => {
    // Find the index of this feature in the parsedGeoJSON
    let index = 0;
    if (parsedGeoJSON && parsedGeoJSON.type === 'FeatureCollection') {
      index = parsedGeoJSON.features.findIndex(f => f === feature);
    } else if (parsedGeoJSON && parsedGeoJSON.type === 'Feature') {
      index = 0;
    }

    // Store layer reference by index
    layerRefs.current[index] = layer;

    if (feature.properties) {
      const props = Object.entries(feature.properties)
        .filter(([_, v]) => v !== null && v !== undefined)
        .map(([k, v]) => `<strong>${k}:</strong> ${v}`)
        .join('<br>');
      if (props) {
        layer.bindPopup(`<div class="geojson-popup">${props}</div>`);
      }
    }

    // Enable editing with Geoman if in edit mode
    if (isEditing) {
      layer.pm.enable({
        allowEditing: true,
        allowRemoval: true,
        allowDragging: true, // Allow dragging for all
      });
    }
  };

  if (loading) {
    return (
      <div className="editor-loading">
        <div className="loading-spinner"></div>
        <p>Loading file...</p>
      </div>
    );
  }

  if (error && !file) {
    return (
      <div className="editor-error-page">
        <AlertCircle size={48} />
        <h2>Error Loading File</h2>
        <p>{error}</p>
        <button className="btn btn-primary" onClick={() => navigate('/dashboard')}>
          Back to Dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="geojson-editor">
      {/* Top Bar */}
      <header className="editor-header">
        <div className="header-left">
          <button className="btn btn-ghost" onClick={() => navigate('/dashboard')}>
            <ArrowLeft size={18} />
            <span className="header-btn-text">Back</span>
          </button>
          <div className="file-title">
            <h1>{file?.name}</h1>
            {file?.lockedBy && (
              <span className="lock-indicator">
                <Lock size={14} />
                {isLockedByOther ? `Locked by ${file.lockedByName}` : 'Editing'}
              </span>
            )}
          </div>
        </div>

        <div className="header-center">
          <div className="view-toggle">
            <button
              className={`btn btn-sm ${viewMode === 'code' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setViewMode('code')}
            >
              <Code size={16} />
              Code
            </button>
            <button
              className={`btn btn-sm ${viewMode === 'split' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setViewMode('split')}
            >
              <Columns size={16} />
              Split
            </button>
            <button
              className={`btn btn-sm ${viewMode === 'map' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setViewMode('map')}
            >
              <Map size={16} />
              Map
            </button>
          </div>
        </div>

        <div className="header-right">
          {!isEditing && !isLockedByOther && (
            <button
              className="btn btn-ghost"
              onClick={handleRefresh}
              disabled={refreshing}
            >
              <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
              <span className="header-btn-text">Refresh</span>
            </button>
          )}

          <button className="btn btn-ghost" onClick={handleDownload}>
            <Download size={18} />
            <span className="header-btn-text">Download</span>
          </button>

          {isEditing ? (
            <>
              <button
                className="btn btn-secondary"
                onClick={handleCancel}
                disabled={saving}
              >
                <X size={18} />
                <span className="header-btn-text">Cancel</span>
              </button>
              <button
                className="btn btn-success"
                onClick={handleSave}
                disabled={saving || !!parseError}
              >
                {saving ? (
                  <Loader size={18} className="animate-spin" />
                ) : (
                  <Save size={18} />
                )}
                <span className="header-btn-text">{saving ? 'Saving...' : 'Save'}</span>
              </button>
            </>
          ) : (
            <button
              className="btn btn-primary"
              onClick={handleEdit}
              disabled={isLockedByOther}
              title={isLockedByOther ? `Locked by ${file?.lockedByName}` : ''}
            >
              {isLockedByOther ? <Lock size={18} /> : <Edit size={18} />}
              <span className="header-btn-text">
                {isLockedByOther ? 'Locked' : 'Edit'}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Status Messages */}
      {(error || success || parseError) && (
        <div className="editor-status">
          {error && (
            <div className="status-message error animate-slide-up">
              <AlertCircle size={16} />
              {error}
              <button onClick={() => setError('')}><X size={14} /></button>
            </div>
          )}
          {success && (
            <div className="status-message success animate-slide-up">
              <CheckCircle size={16} />
              {success}
            </div>
          )}
          {parseError && isEditing && (
            <div className="status-message warning animate-slide-up">
              <AlertCircle size={16} />
              {parseError}
            </div>
          )}
        </div>
      )}

      {/* Editor Content */}
      <div className={`editor-content view-${viewMode}`}>
        {/* Code Editor */}
        {(viewMode === 'code' || viewMode === 'split') && (
          <div className="code-panel">
            <div className="panel-header">
              <span>GeoJSON Editor</span>
              {isEditing && (
                <button className="btn btn-ghost btn-sm" onClick={formatCode}>
                  Format
                </button>
              )}
            </div>
            <div className="monaco-wrapper">
              <MonacoEditor
                height="100%"
                language="json"
                value={editorContent}
                onChange={(value) => setEditorContent(value || '')}
                onMount={handleEditorMount}
                options={{
                  readOnly: !isEditing,
                  minimap: { enabled: false },
                  fontSize: 13,
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  wordWrap: 'on',
                  tabSize: 2,
                  automaticLayout: true,
                  formatOnPaste: true,
                  folding: true,
                  foldingStrategy: 'indentation',
                  renderLineHighlight: isEditing ? 'all' : 'none',
                  cursorStyle: isEditing ? 'line' : 'line-thin',
                }}
                theme="vs-light"
              />
            </div>
          </div>
        )}

        {/* Map Preview */}
        {(viewMode === 'map' || viewMode === 'split') && (
          <div className="map-panel">
            <div className="panel-header">
              <span>Map Preview</span>
              {parsedGeoJSON && !parseError && (
                <span className="feature-count">
                  {parsedGeoJSON.type === 'FeatureCollection'
                    ? `${parsedGeoJSON.features?.length || 0} features`
                    : '1 feature'}
                </span>
              )}
            </div>
            <div className="map-wrapper">
              {parsedGeoJSON && !parseError ? (
                <MapContainer
                  center={[0, 0]}
                  zoom={2}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <GeoJSON
                    key={geoJsonKey.current}
                    data={parsedGeoJSON}
                    style={geoJsonStyle}
                    onEachFeature={onEachFeature}
                    pointToLayer={(feature, latlng) => {
                      return L.circleMarker(latlng, {
                        radius: 8,
                        fillColor: '#3b82f6',
                        color: '#1d4ed8',
                        weight: 2,
                        opacity: 1,
                        fillOpacity: 0.7
                      });
                    }}
                  />
                  <FitBounds geojson={parsedGeoJSON} />
                  <MapResizeHandler viewMode={viewMode} />
                  {isEditing && <GeomanControls onUpdate={updateGeoJSONFromMap} parsedGeoJSON={parsedGeoJSON} layerRefs={layerRefs} />}
                </MapContainer>
              ) : (
                <div className="map-error">
                  <AlertCircle size={32} />
                  <p>{parseError || 'No valid GeoJSON to display'}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default GeoJSONEditor;
