/**
 * Supabase Integration Draft
 * 
 * This file contains draft code for connecting to Supabase
 * to store GeoJSON files in production environment.
 * 
 * To use:
 * 1. Create a Supabase project at https://supabase.com
 * 2. Set up the following environment variables:
 *    - SUPABASE_URL: Your Supabase project URL
 *    - SUPABASE_ANON_KEY: Your Supabase anonymous/public key
 * 3. Create the required tables using the SQL below
 * 4. Replace the local file storage functions in server.js with these
 */

const { createClient } = require('@supabase/supabase-js');

// Initialize Supabase client
const supabaseUrl = process.env.SUPABASE_URL || 'YOUR_SUPABASE_URL';
const supabaseKey = process.env.SUPABASE_ANON_KEY || 'YOUR_SUPABASE_ANON_KEY';

const supabase = createClient(supabaseUrl, supabaseKey);

/**
 * SQL to create tables in Supabase:
 * 
 * -- Users table
 * CREATE TABLE users (
 *   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *   username VARCHAR(255) UNIQUE NOT NULL,
 *   password_hash VARCHAR(255) NOT NULL,
 *   created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
 * );
 * 
 * -- Files metadata table
 * CREATE TABLE files (
 *   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *   name VARCHAR(255) NOT NULL,
 *   owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
 *   locked_by UUID REFERENCES users(id) ON DELETE SET NULL,
 *   locked_at TIMESTAMP WITH TIME ZONE,
 *   created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
 *   updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
 * );
 * 
 * -- File sharing table
 * CREATE TABLE file_shares (
 *   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *   file_id UUID REFERENCES files(id) ON DELETE CASCADE,
 *   user_id UUID REFERENCES users(id) ON DELETE CASCADE,
 *   created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
 *   UNIQUE(file_id, user_id)
 * );
 * 
 * -- GeoJSON content stored in Supabase Storage bucket
 * -- Create a bucket named 'geojson-files' in Supabase Storage
 */

// User functions
const SupabaseUserDAO = {
  async findByUsername(username) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .ilike('username', username)
      .single();
    
    if (error) return null;
    return data;
  },

  async findById(id) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', id)
      .single();
    
    if (error) return null;
    return data;
  },

  async create(username, passwordHash) {
    const { data, error } = await supabase
      .from('users')
      .insert([{ username, password_hash: passwordHash }])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async search(query, excludeUserId) {
    const { data, error } = await supabase
      .from('users')
      .select('id, username')
      .ilike('username', `%${query}%`)
      .neq('id', excludeUserId)
      .limit(10);
    
    if (error) return [];
    return data;
  }
};

// File functions
const SupabaseFileDAO = {
  async findByUser(userId) {
    // Get owned files
    const { data: ownedFiles, error: ownedError } = await supabase
      .from('files')
      .select(`
        *,
        owner:users!owner_id(username),
        locked_by_user:users!locked_by(username)
      `)
      .eq('owner_id', userId);

    // Get shared files
    const { data: sharedFileIds, error: sharedError } = await supabase
      .from('file_shares')
      .select('file_id')
      .eq('user_id', userId);

    if (sharedFileIds && sharedFileIds.length > 0) {
      const { data: sharedFiles } = await supabase
        .from('files')
        .select(`
          *,
          owner:users!owner_id(username),
          locked_by_user:users!locked_by(username)
        `)
        .in('id', sharedFileIds.map(s => s.file_id));

      return [...(ownedFiles || []), ...(sharedFiles || [])];
    }

    return ownedFiles || [];
  },

  async findById(fileId) {
    const { data, error } = await supabase
      .from('files')
      .select(`
        *,
        owner:users!owner_id(username),
        locked_by_user:users!locked_by(username)
      `)
      .eq('id', fileId)
      .single();
    
    if (error) return null;
    return data;
  },

  async create(name, ownerId) {
    const { data, error } = await supabase
      .from('files')
      .insert([{ name, owner_id: ownerId }])
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async update(fileId, updates) {
    const { data, error } = await supabase
      .from('files')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', fileId)
      .select()
      .single();
    
    if (error) throw error;
    return data;
  },

  async delete(fileId) {
    const { error } = await supabase
      .from('files')
      .delete()
      .eq('id', fileId);
    
    if (error) throw error;
  },

  async lock(fileId, userId) {
    return this.update(fileId, { 
      locked_by: userId, 
      locked_at: new Date().toISOString() 
    });
  },

  async unlock(fileId) {
    return this.update(fileId, { 
      locked_by: null, 
      locked_at: null 
    });
  },

  async getSharedUsers(fileId) {
    const { data, error } = await supabase
      .from('file_shares')
      .select(`
        user:users(id, username)
      `)
      .eq('file_id', fileId);
    
    if (error) return [];
    return data.map(s => s.user);
  },

  async shareWith(fileId, userId) {
    const { error } = await supabase
      .from('file_shares')
      .insert([{ file_id: fileId, user_id: userId }]);
    
    if (error) throw error;
  },

  async unshareWith(fileId, userId) {
    const { error } = await supabase
      .from('file_shares')
      .delete()
      .eq('file_id', fileId)
      .eq('user_id', userId);
    
    if (error) throw error;
  },

  async hasAccess(fileId, userId) {
    const file = await this.findById(fileId);
    if (!file) return false;
    
    if (file.owner_id === userId) return true;
    
    const { data } = await supabase
      .from('file_shares')
      .select('id')
      .eq('file_id', fileId)
      .eq('user_id', userId)
      .single();
    
    return !!data;
  }
};

// Storage functions for GeoJSON content
const SupabaseStorage = {
  async uploadGeoJSON(fileId, content) {
    const { error } = await supabase.storage
      .from('geojson-files')
      .upload(`${fileId}.geojson`, JSON.stringify(content, null, 2), {
        contentType: 'application/geo+json',
        upsert: true
      });
    
    if (error) throw error;
  },

  async downloadGeoJSON(fileId) {
    const { data, error } = await supabase.storage
      .from('geojson-files')
      .download(`${fileId}.geojson`);
    
    if (error) throw error;
    
    const text = await data.text();
    return JSON.parse(text);
  },

  async deleteGeoJSON(fileId) {
    const { error } = await supabase.storage
      .from('geojson-files')
      .remove([`${fileId}.geojson`]);
    
    if (error) throw error;
  }
};

module.exports = {
  supabase,
  SupabaseUserDAO,
  SupabaseFileDAO,
  SupabaseStorage
};
