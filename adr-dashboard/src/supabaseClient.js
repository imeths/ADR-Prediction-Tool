// src/supabaseClient.js

import { createClient } from '@supabase/supabase-js';

// --- VITAL: REPLACE with your Supabase project's credentials ---
const supabaseUrl = 'https://lylthivgezphjtzwgxgn.supabase.co'; // Replace with your Supabase Project URL
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx5bHRoaXZnZXpwaGp0endneGduIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM2NTgzMzEsImV4cCI6MjA3OTIzNDMzMX0.3tsZLJERX3B1uqTrDyVCK_1oSfHD_Za4ElfHg_8UPZU'; // Replace with your Supabase Public Anon Key

// --- Supabase Client Initialization ---
const supabase =
  supabaseUrl && supabaseUrl !== 'https://lylthivgezphjtzwgxgn.supabase.co' && supabaseAnonKey && supabaseAnonKey !== 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx5bHRoaXZnZXpwaGp0endneGduIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM2NTgzMzEsImV4cCI6MjA3OTIzNDMzMX0.3tsZLJERX3B1uqTrDyVCK_1oSfHD_Za4ElfHg_8UPZU'
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

// --- Service Object Definition ---
// This object is imported by other parts of the application (e.g., App.jsx)
const SupabaseService = {
  supabase,
  // isConfigured is a boolean flag that indicates whether the credentials have been provided.
  // The UI uses this to show a "Setup Required" screen until the .env file is configured.
  isConfigured: !!supabase,
};

export default SupabaseService;
