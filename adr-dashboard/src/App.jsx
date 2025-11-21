import React, { useState, useEffect, useCallback } from 'react';
import { createClient } from '@supabase/supabase-js'; // RE-INTRODUCED: Standard import, expected to work in Vite environment

// --- Icon Imports ---
import {
  LayoutDashboard,
  Search,
  FileText,
  Upload,
  UserCircle,
  LogOut,
  Menu,
  X,
  Loader2,
  Flag,
  AlertCircle,
  CheckCircle2,
  FileWarning,
  Database,
  BrainCircuit,
  Settings,
  Mail,
  Lock,
  Info
} from 'lucide-react';

// --- Supabase Configuration Setup (FINAL CONFIG) ---
// IMPORTANT: These are your actual keys provided by you.
const SUPABASE_URL = "https://lylthivgezphjtzwgxgn.supabase.co"; 
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx5bHRoaXZnZXpwaGp0endneGduIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM2NTgzMzEsImV4cCI6MjA3OTIzNDMzMX0.3tsZLJERX3B1uqTrDyVCK_1oSfHD_Za4ElfHg_8UPZU"; 

let supabase = null;
let isConfigured = false;

// Initialize Supabase Client (Standard logic using imported createClient)
if (typeof createClient !== 'undefined' && SUPABASE_URL && SUPABASE_ANON_KEY) {
    if (SUPABASE_URL.startsWith("http")) { 
        try {
            supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
            isConfigured = true;
            console.log("SUPABASE: Client successfully initialized.");
        } catch (e) {
            console.error("SUPABASE ERROR: Failed to create client.", e);
        }
    }
}

// Check for successful client initialization (for the SetupScreen logic)
const { supabase: supabaseClient, isConfigured: isConfiguredClient } = { supabase, isConfigured };


// --- Mock API (Simulates the Python Model) ---
const fakeApiCall = (inputText) => {
  return new Promise((resolve) => {
    setTimeout(() => {
      // Logic based on keywords (for mock data)
      const hasHeadache = /headache/i.test(inputText);
      const hasNausea = /nausea|sick/i.test(inputText);
      let predictions = [];
      let riskCategory = "Low";
      let highlights = [];

      if (hasHeadache) {
        predictions.push({ name: "Headache", score: 0.92 });
        highlights.push({ text: "headache", adr: "Headache" });
      }
      if (hasNausea) {
        predictions.push({ name: "Nausea", score: 0.78 });
        highlights.push({ text: "sick", adr: "Nausea" });
      }
      if (!hasHeadache && !hasNausea && inputText.length > 10) {
          predictions.push({ name: "Fatigue", score: 0.61 });
          highlights.push({ text: inputText.substring(5, 12), adr: "Fatigue" });
      }

      if (predictions.length > 1) {
        riskCategory = "High";
      } else if (predictions.length === 1) {
        riskCategory = "Moderate";
      }

      resolve({
        id: `pred_${Date.now()}`, // Unique ID for history
        inputText: inputText,
        riskCategory: riskCategory,
        predictions: predictions.sort((a, b) => b.score - a.score),
        explainability: {
          highlights: highlights,
        },
        timestamp: new Date().toISOString()
      });
    }, 1500);
  });
};

// --- History Fetching and Realtime Listener (Supabase) ---

const useHistory = (user) => {
    const [history, setHistory] = useState([]);

    const fetchHistory = useCallback(async () => {
        if (!user || !supabaseClient || !isConfiguredClient) return;

        console.log("HISTORY: Fetching history for user:", user.id); // DEBUG

        // Fetching records where the user_id column matches the logged-in user's ID
        const { data, error } = await supabaseClient
            .from('history')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(20);

        if (error) {
            console.error('Error fetching history (Check RLS Policies and Table Name!):', error); // DEBUG
            return;
        }

        // Map data to the format the UI expects
        const cleanHistory = data.map(item => ({
            id: item.id,
            inputText: item.input_text,
            riskCategory: item.risk_category,
            // prediction_data column stores the full JSON object from the mock API
            predictions: item.prediction_data.predictions,
            explainability: item.prediction_data.explainability,
            timestamp: item.created_at
        }));

        setHistory(cleanHistory);
        console.log(`HISTORY: Fetched ${cleanHistory.length} records.`); // DEBUG
    }, [user]);

    useEffect(() => {
        if (!user) {
            setHistory([]);
            return;
        }

        fetchHistory();

        // --- Realtime Listener ---
        if (supabaseClient && user && isConfiguredClient) {
            console.log("HISTORY: Setting up realtime listener."); // DEBUG
            
            const subscription = supabaseClient
                .channel('history_channel')
                .on('postgres_changes', {
                    event: '*',
                    schema: 'public',
                    table: 'history'
                }, (payload) => {
                    // Only refresh if the change involves the current user
                    if ((payload.new && payload.new.user_id === user.id) || payload.eventType === 'DELETE') {
                          console.log("HISTORY: Realtime change detected. Refetching."); // DEBUG
                          fetchHistory();
                    }
                })
                .subscribe();

            return () => {
                supabaseClient.removeChannel(subscription);
            };
        }
    }, [user, fetchHistory]);

    return [history, fetchHistory];
};


// --- Auth Service & Handlers (Supabase) ---

const useAuth = () => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [authError, setAuthError] = useState(null);

    useEffect(() => {
        if (!supabaseClient || !isConfiguredClient) {
            setLoading(false); 
            console.log("AUTH: Supabase client not configured or initialized."); // DEBUG
            return;
        }
        
        console.log("AUTH: Starting auth listener..."); // DEBUG

        // Listener for authentication state changes
        const { data: { subscription } } = supabaseClient.auth.onAuthStateChange(
            (event, session) => {
                console.log("AUTH EVENT:", event); // <<< CRITICAL DEBUG LOG
                console.log("SESSION DATA:", session);   // <<< CRITICAL DEBUG LOG
                
                const sessionUser = session?.user;
                if (sessionUser) {
                    // Map Supabase user object to simple object the App expects
                    setUser({
                        id: sessionUser.id,
                        email: sessionUser.email || sessionUser.user_metadata?.email,
                        displayName: sessionUser.user_metadata?.full_name || sessionUser.email?.split('@')[0] || 'User',
                        photoURL: sessionUser.user_metadata?.avatar_url
                    });
                    console.log("AUTH: User found. Setting user state."); // DEBUG
                } else {
                    setUser(null);
                    console.log("AUTH: No user session found. User is null."); // DEBUG
                }
                setLoading(false); // Authentication state has resolved (initial session checked)
            }
        );

        // The cleanup function uses the subscription.unsubscribe() method
        return () => {
            if (subscription && typeof subscription.unsubscribe === 'function') {
                subscription.unsubscribe();
            }
        };
    }, []);

    const handleGoogleLogin = async () => {
        if (!supabaseClient) return;
        setAuthError(null);
        console.log("AUTH: Initiating Google login..."); // DEBUG
        const { error } = await supabaseClient.auth.signInWithOAuth({
            provider: 'google',
            options: {
                 // Important for local dev: forces browser redirect to handle OAuth flow
                 redirectTo: window.location.origin,
            }
        });

        if (error) {
            console.error('Google login failed:', error);
            setAuthError(error.message);
        }
    };

    const handleManualSignUp = async (email, password) => {
        if (!supabaseClient) return;
        setAuthError(null);
        const { error } = await supabaseClient.auth.signUp({ email, password });
        if (error) {
            setAuthError(error.message);
        } else {
             console.log("Account created successfully. Confirmation email sent.");
             alert("Account created! Please check your email to confirm your account before logging in.");
        }
    };

    const handleManualLogin = async (email, password) => {
        if (!supabaseClient) return;
        setAuthError(null);
        const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) {
            setAuthError(error.message);
        }
    };

    const handleLogout = async () => {
        if (!supabaseClient) return;
        setAuthError(null);
        await supabaseClient.auth.signOut();
    };

    return { user, loading, authError, handleGoogleLogin, handleManualLogin, handleManualSignUp, handleLogout };
};


// --- UI Sub-Components ---

const SetupScreen = () => (
    <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 p-4 text-center">
      <div className="bg-white p-8 rounded-lg shadow-lg max-w-md w-full">
        <AlertCircle className="w-16 h-16 text-amber-500 mx-auto mb-4" />
        <h1 className="text-2xl font-bold text-slate-800 mb-2">Supabase Setup Required</h1>
        <p className="text-slate-600 mb-6">
          Please follow the zero-cost setup guide to connect your Supabase project.
        </p>

        <ol className="text-left text-sm text-slate-700 space-y-3 mb-6 bg-slate-50 p-4 rounded border border-slate-200">
          <li>1. Create a free Supabase project.</li>
          <li>2. Get your Project URL and Public Anon Key, and paste them into the code's **Configuration Section**.</li>
          <li>3. **Crucial Table Setup:** Go to Supabase SQL Editor and run the following commands to create and secure your `history` table:</li>
          <pre className="text-xs bg-slate-800 text-green-300 p-2 rounded-md overflow-x-auto">
              -- Run this to clear old history table (if it exists)
              DROP TABLE IF EXISTS public.history;
              
              -- Create the new table with user_id foreign key
              CREATE TABLE public.history (
                  id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
                  created_at TIMESTAMPTZ DEFAULT NOW(),
                  user_id UUID REFERENCES auth.users (id) NOT NULL,
                  input_text TEXT,
                  risk_category TEXT,
                  prediction_data JSONB
              );
              
              -- Enable RLS and policies
              ALTER TABLE public.history ENABLE ROW LEVEL SECURITY;
              
              CREATE POLICY "Users can only view their own history"
              ON public.history FOR SELECT
              TO authenticated
              USING (auth.uid() = user_id);
              
              CREATE POLICY "Users can only insert their own history"
              ON public.history FOR INSERT
              TO authenticated
              WITH CHECK (auth.uid() = user_id);
          </pre>
        </ol>
        <p className="text-xs text-slate-500">
          Once the configuration is updated and the database commands are run, the page will automatically refresh and show the Login screen.
        </p>
      </div>
    </div>
  );

const LoginScreen = ({ onGoogleLogin, onManualLogin, onManualSignUp, authError }) => {
    const [isSignUp, setIsSignUp] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");

    const handleSubmit = (e) => {
      e.preventDefault();
      if (isSignUp) {
        onManualSignUp(email, password);
      } else {
        onManualLogin(email, password);
      }
    };

    return (
      <div className="flex min-h-screen bg-slate-50">
        {/* Left Side - Form */}
        <div className="flex flex-col justify-center w-full px-4 py-12 sm:px-6 lg:flex-none lg:w-1/2 xl:w-5/12 bg-white shadow-xl z-10">
          <div className="w-full max-w-sm mx-auto lg:w-96">
            <div className="text-center lg:text-left">
              <div className="flex items-center justify-center lg:justify-start space-x-2 text-blue-600">
                  <BrainCircuit className="w-10 h-10" />
                  <span className="text-2xl font-bold text-slate-800">ADR Tool</span>
              </div>
              <h2 className="mt-8 text-3xl font-bold tracking-tight text-slate-900">
                {isSignUp ? "Create an account" : "Welcome back"}
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                {isSignUp
                  ? "Sign up to start analyzing patient reviews."
                  : "Please sign in to access your dashboard."}
              </p>
            </div>

            <div className="mt-8">
              {/* Google Button */}
              <div>
                <p className="text-sm font-medium text-slate-700">Sign in with</p>
                <div className="mt-2 grid grid-cols-1 gap-3">
                  <button
                    onClick={onGoogleLogin}
                    type="button"
                    className="flex items-center justify-center w-full px-4 py-2 text-sm font-medium text-slate-500 bg-white border border-slate-300 rounded-md shadow-sm hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                  >
                    <svg className="w-5 h-5 mr-2" viewBox="0 0 24 24">
                      <path
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        fill="#4285F4"
                      />
                      <path
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        fill="#34A853"
                      />
                      <path
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        fill="#FBBC05"
                      />
                      <path
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        fill="#EA4335"
                      />
                    </svg>
                    Google
                  </button>
                </div>
              </div>

              <div className="relative mt-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-300" />
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-2 bg-white text-slate-500">Or continue with email</span>
                </div>
              </div>

              {/* Manual Auth Form */}
              <form className="mt-6 space-y-6" onSubmit={handleSubmit}>
                {authError && (
                  <div className="p-3 text-sm text-red-600 bg-red-50 rounded-md border border-red-200">
                    {authError}
                  </div>
                )}

                <div>
                  <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                    Email address
                  </label>
                  <div className="mt-1 relative rounded-md shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Mail className="h-5 w-5 text-slate-400" />
                    </div>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="block w-full pl-10 sm:text-sm border-slate-300 rounded-md focus:ring-blue-500 focus:border-blue-500 py-2 border"
                      placeholder="you@example.com"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                    Password
                  </label>
                  <div className="mt-1 relative rounded-md shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Lock className="h-5 w-5 text-slate-400" />
                    </div>
                    <input
                      id="password"
                      name="password"
                      type="password"
                      autoComplete={isSignUp ? "new-password" : "current-password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="block w-full pl-10 sm:text-sm border-slate-300 rounded-md focus:ring-blue-500 focus:border-blue-500 py-2 border"
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                <div>
                  <button
                    type="submit"
                    className="flex justify-center w-full px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-md shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                  >
                    {isSignUp ? "Create Account" : "Sign In"}
                  </button>
                </div>
              </form>

              {/* Toggle Sign Up / Sign In */}
              <div className="mt-6 text-center">
                  <button
                      onClick={() => { setIsSignUp(!isSignUp); }}
                      className="text-sm font-medium text-blue-600 hover:text-blue-500"
                  >
                      {isSignUp ? "Already have an account? Sign in" : "Don't have an account? Sign up"}
                  </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side - Image */}
        <div className="hidden lg:block relative w-0 flex-1">
          <img
            className="absolute inset-0 h-full w-full object-cover"
            src="https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?ixlib=rb-4.0.3&auto=format&fit=crop&w=2070&q=80"
            alt="Medical team analyzing data"
          />
          <div className="absolute inset-0 bg-blue-900/20 mix-blend-multiply" />
        </div>
      </div>
    );
  };

  const Sidebar = ({ history, onSelectQuery, onLogout, onSetPage, currentPage, isSidebarOpen, onToggleSidebar, user }) => {
    const navItems = [
      { name: "Dashboard", icon: LayoutDashboard, page: "dashboard" },
      { name: "Search Reviews", icon: Search, page: "search_reviews" },
      { name: "Search by Drug", icon: FileText, page: "search_drug" },
      { name: "Data Sources", icon: Database, page: "data_sources" },
      { name: "Settings", icon: Settings, page: "settings" },
    ];

    const renderHistory = () => {
      if (!history || history.length === 0) {
        return (
          <p className="px-4 text-sm text-slate-400">
            No history found.
          </p>
        );
      }
      return history.map((item) => (
        <button
          key={item.id}
          onClick={() => {
            onSelectQuery(item);
            if (onToggleSidebar) onToggleSidebar();
          }}
          className="w-full text-left px-4 py-2 text-sm text-slate-600 truncate rounded-md hover:bg-blue-50 hover:text-blue-700"
        >
          {item.inputText.substring(0, 25)}...
        </button>
      ));
    };

    return (
      <>
        {isSidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-slate-900/50 md:hidden"
            onClick={onToggleSidebar}
          ></div>
        )}

        <nav
          className={`fixed md:relative inset-y-0 left-0 z-30 flex flex-col w-64 px-4 py-5 overflow-y-auto bg-white border-r border-slate-200 transform ${
            isSidebarOpen ? "translate-x-0" : "-translate-x-full"
          } md:translate-x-0 transition-transform duration-300 ease-in-out shadow-lg md:shadow-none`}
        >
          <div className="flex items-center justify-between px-2">
            <div className="flex items-center space-x-2">
              <BrainCircuit className="w-8 h-8 text-blue-600" />
              <span className="text-xl font-bold text-slate-800">ADR Tool</span>
            </div>
            <button onClick={onToggleSidebar} className="p-1 text-slate-400 rounded-md md:hidden hover:text-slate-600">
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="flex-1 mt-8">
            <div className="space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.name}
                  onClick={() => {
                    onSetPage(item.page);
                    if (onToggleSidebar) onToggleSidebar();
                  }}
                  className={`flex items-center w-full px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                    currentPage === item.page
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <item.icon className={`w-5 h-5 mr-3 ${currentPage === item.page ? "text-blue-600" : "text-slate-400"}`} aria-hidden="true" />
                  {item.name}
                </button>
              ))}
            </div>

            <div className="mt-8">
              <h3
                className="px-4 text-xs font-semibold tracking-wider text-slate-400 uppercase"
                id="history-label"
              >
                Recent History
              </h3>
              <div className="mt-3 space-y-1" aria-labelledby="history-label">
                {renderHistory()}
              </div>
            </div>
          </div>

          <div className="flex-shrink-0">
            <div className="p-3 space-y-3 border-t border-slate-200">
                {user && (
                  <div className="flex items-center space-x-3">
                    {user.photoURL ? (
                        <img src={user.photoURL} alt="User" className="w-8 h-8 rounded-full" />
                    ) : (
                        <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold">
                            {user.displayName?.charAt(0).toUpperCase()}
                        </div>
                    )}
                    <div className="overflow-hidden">
                      <p className="text-sm font-medium text-slate-700 truncate">{user.displayName || "User"}</p>
                      <p className="text-xs text-slate-500 truncate">{user.email}</p>
                    </div>
                  </div>
                )}
              <button
                onClick={onLogout}
                className="flex items-center justify-center w-full px-3 py-2 text-sm font-medium text-slate-600 rounded-md hover:bg-red-50 hover:text-red-600 border border-transparent hover:border-red-100"
              >
                <LogOut className="w-4 h-4 mr-3" aria-hidden="true" />
                Logout
              </button>
            </div>
          </div>
        </nav>
      </>
    );
  };

  const InputTabs = ({ onSubmit, isLoading }) => {
    const [activeTab, setActiveTab] = useState("paste");
    const [inputText, setInputText] = useState("");

    const handlePasteSubmit = (e) => {
      e.preventDefault();
      if (inputText.trim()) {
        onSubmit(inputText);
      }
    };

    const tabs = [
      { id: "paste", name: "Paste Text", icon: FileText },
      { id: "upload", name: "Upload CSV", icon: Upload },
    ];

    return (
      <div className="w-full max-w-4xl mx-auto">
        <div className="border-b border-slate-200">
          <nav className="flex -mb-px space-x-6" aria-label="Tabs">
            {tabs.map((tab) => (
              <button
                key={tab.name}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center px-1 py-4 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab.id
                    ? "border-blue-500 text-blue-600"
                    : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
                }`}
              >
                <tab.icon className="w-5 h-5 mr-2" />
                {tab.name}
              </button>
            ))}
          </nav>
        </div>

        <div className="py-6">
          {activeTab === "paste" && (
            <form onSubmit={handlePasteSubmit}>
              <div className="bg-white p-1 rounded-lg shadow-sm border border-slate-200">
                  <textarea
                  rows={6}
                  name="reviewText"
                  id="reviewText"
                  className="block w-full p-3 text-slate-800 bg-white border-0 rounded-md resize-none focus:ring-0 sm:text-sm placeholder:text-slate-400"
                  placeholder="Paste a patient review here... e.g., 'I took the new medicine and got a terrible headache and felt sick.'"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  />
                  <div className="flex items-center justify-between px-3 py-2 border-t border-slate-100 bg-slate-50/50 rounded-b-md">
                      <p className="text-xs text-slate-500">Ready to analyze</p>
                      <button
                          type="submit"
                          disabled={isLoading || !inputText.trim()}
                          className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-md shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                          {isLoading ? (
                          <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Analyzing...
                          </>
                          ) : (
                          "Predict ADRs"
                          )}
                      </button>
                  </div>
              </div>
            </form>
          )}
          {activeTab === "upload" && (
            <div className="flex items-center justify-center w-full">
              <label
                htmlFor="file-upload"
                className="relative flex flex-col items-center justify-center w-full h-48 border-2 border-slate-300 border-dashed rounded-lg cursor-pointer bg-slate-50 hover:bg-slate-100 transition-colors"
              >
                <div className="text-center">
                  <Upload className="w-12 h-12 mx-auto text-slate-400" />
                  <p className="mt-1 text-sm text-slate-600">
                    <span className="font-semibold text-blue-600">Click to upload</span> or drag and drop
                  </p>
                  <p className="text-xs text-slate-500">CSV file up to 10MB</p>
                </div>
                <input id="file-upload" name="file-upload" type="file" className="sr-only" accept=".csv" />
              </label>
            </div>
          )}
        </div>
      </div>
    );
  };

  const RiskCategoryDisplay = ({ category }) => {
    const riskStyles = {
      Low: {
        icon: CheckCircle2,
        bgColor: "bg-green-50",
        textColor: "text-green-700",
        borderColor: "border-green-200",
        descriptionColor: "text-green-800"
      },
      Moderate: {
        icon: FileWarning,
        bgColor: "bg-amber-50",
        textColor: "text-amber-700",
        borderColor: "border-amber-200",
        descriptionColor: "text-amber-800"
      },
      High: {
        icon: AlertCircle,
        bgColor: "bg-red-50",
        textColor: "text-red-700",
        borderColor: "border-red-200",
        descriptionColor: "text-red-800"
      },
    };

    const style = riskStyles[category] || riskStyles.Low;
    const Icon = style.icon;

    return (
      <div className={`p-5 border rounded-lg shadow-sm ${style.bgColor} ${style.borderColor}`}>
        <div className="flex">
          <div className="flex-shrink-0">
            <Icon className={`w-6 h-6 ${style.textColor}`} aria-hidden="true" />
          </div>
          <div className="ml-3">
            <h3 className={`text-lg font-medium ${style.textColor}`}>
              Overall Risk: {category}
            </h3>
            <div className={`mt-1 text-sm ${style.descriptionColor}`}>
              <p>
                Based on the text analysis, the model has classified this review as
                a <strong>{category.toLowerCase()} risk</strong> for potential adverse reactions.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const PredictionResults = ({ prediction }) => {
    if (!prediction) return null;

    return (
      <div className="mt-8 space-y-6">
        <RiskCategoryDisplay category={prediction.riskCategory} />

        <div className="bg-white rounded-lg shadow-md border border-slate-200 overflow-hidden">
          <h3 className="px-6 py-4 text-lg font-medium text-slate-800 bg-slate-50 border-b border-slate-200">
            Predicted ADRs
          </h3>
          <div>
            {prediction.predictions.length === 0 ? (
              <p className="px-6 py-4 text-slate-500">No adverse reactions predicted.</p>
            ) : (
              <ul className="divide-y divide-slate-200">
                {prediction.predictions.map((adr, idx) => (
                  <li key={idx} className="flex items-center justify-between px-6 py-4 hover:bg-slate-50">
                    <div>
                      <p className="text-md font-semibold text-slate-800">{adr.name}</p>
                      <p className="text-sm text-slate-500">
                        Confidence Score: <span className="font-medium text-blue-600">{(adr.score * 100).toFixed(0)}%</span>
                      </p>
                    </div>
                    <button className="flex items-center px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-full hover:bg-slate-50 shadow-sm">
                      <Flag className="w-3 h-3 mr-1.5 text-slate-500" />
                      Flag for Review
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    );
  };

  const ExplainabilityPanel = ({ prediction }) => {
    if (!prediction) return null;

    const { inputText, explainability } = prediction;
    const highlights = explainability.highlights || [];

    const getHighlightedText = () => {
      let parts = [];
      let lastIndex = 0;

      const sortedHighlights = highlights
        .map((h, index) => {
          const startIndex = inputText.toLowerCase().indexOf(h.text.toLowerCase());
          if (startIndex === -1) return null;
          return {
            ...h,
            startIndex,
            endIndex: startIndex + h.text.length,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.startIndex - b.startIndex);

      if (sortedHighlights.length === 0) {
        return <span>{inputText}</span>;
      }

      sortedHighlights.forEach((h, i) => {
        if (h.startIndex > lastIndex) {
          parts.push(
            <span key={`text-${i}`}>{inputText.substring(lastIndex, h.startIndex)}</span>
          );
        }
        parts.push(
          <span
            key={`highlight-${i}`}
            className="px-1 rounded bg-yellow-100 text-yellow-800 border-b-2 border-yellow-300 font-medium mx-0.5"
            title={`Predicted: ${h.adr}`}
          >
            {inputText.substring(h.startIndex, h.endIndex)}
          </span>
        );
        lastIndex = h.endIndex;
      });

      if (lastIndex < inputText.length) {
        parts.push(
          <span key="text-last">{inputText.substring(lastIndex)}</span>
        );
      }

      return parts;
    };

    return (
      <div className="mt-8">
        <div className="bg-white rounded-lg shadow-md border border-slate-200">
          <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
                 <h3 className="text-lg font-medium text-slate-800">
                   Explainable AI (XAI)
                 </h3>
               <span className="text-xs font-medium px-2 py-1 bg-blue-100 text-blue-700 rounded-full">
                   Analysis
               </span>
          </div>
          <div className="p-6">
            <p className="text-sm text-slate-500 mb-4">
              The model identified the following key phrases (highlighted) to make its predictions.
            </p>
            <div className="p-5 bg-slate-50 rounded-md text-slate-800 leading-relaxed border border-slate-200 text-lg font-light">
              {getHighlightedText()}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const PlaceholderPage = ({ title, icon: Icon }) => {
    return (
      <div className="flex flex-col items-center justify-center h-full text-slate-400">
        <div className="p-4 bg-slate-100 rounded-full mb-4">
           <Icon className="w-12 h-12 text-slate-300" />
        </div>
        <h2 className="text-xl font-semibold text-slate-600">{title}</h2>
        <p className="mt-2 text-slate-500">This feature is in development.</p>
      </div>
    );
  };

  const MainDashboard = ({
    currentPage,
    currentPrediction,
    isLoading,
    onSubmit,
  }) => {
    switch (currentPage) {
      case "dashboard":
        return (
          <>
            <div className="mb-8">
                <h1 className="text-2xl font-bold text-slate-800">Dashboard</h1>
                <p className="text-slate-500">Analyze patient reviews for potential adverse drug reactions.</p>
            </div>
            <InputTabs onSubmit={onSubmit} isLoading={isLoading} />
            {isLoading && (
              <div className="flex flex-col justify-center items-center h-64 space-y-4">
                <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
                <p className="text-slate-500 font-medium">Processing review with AI...</p>
              </div>
            )}
            {currentPrediction && (
              <div className="mt-8 max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8">
                <PredictionResults prediction={currentPrediction} />
                <ExplainabilityPanel prediction={currentPrediction} />
              </div>
            )}
          </>
        );
      case "search_reviews":
        return <PlaceholderPage title="Search Reviews" icon={Search} />;
      case "search_drug":
        return <PlaceholderPage title="Search by Drug" icon={FileText} />;
      case "data_sources":
        return <PlaceholderPage title="Data Sources" icon={Database} />;
      case "settings":
        return <PlaceholderPage title="Settings" icon={Settings} />;
      default:
        return <PlaceholderPage title="Dashboard" icon={LayoutDashboard} />;
    }
  };

  /**
   * Main App Component
   * Integrates Supabase Auth and Database.
   */
  export default function App() {
    const [user, setUser] = useState(null);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [currentPage, setCurrentPage] = useState("dashboard");
    const [history, setHistory] = useState([]);
    const [currentPrediction, setCurrentPrediction] = useState(null);
    const [isLoading, setIsLoading] = useState(false);

    // --- Hook for Supabase Auth/User State ---
    const { user: supabaseUser, loading: authLoading, authError, handleGoogleLogin, handleManualLogin, handleManualSignUp, handleLogout } = useAuth();

    // --- Custom Hooks for History ---
    const [historyData, fetchHistory] = useHistory(supabaseUser);

    // Sync state from hook to local component state
    useEffect(() => {
        setUser(supabaseUser);
        setHistory(historyData);
    }, [supabaseUser, historyData]);

    // --- Handlers ---

    const toggleSidebar = () => {
      setIsSidebarOpen(!isSidebarOpen);
    };

    const handleSetPage = (page) => {
      setCurrentPage(page);
      setCurrentPrediction(null);
    };

    const handlePredictionSubmit = useCallback(async (inputText) => {
      if (user) { 
        setIsLoading(true);
        setCurrentPrediction(null);
        if (currentPage !== "dashboard") setCurrentPage("dashboard");

        try {
          const prediction = await fakeApiCall(inputText);

          // --- Save to Supabase (Production-Grade History) ---
          if (supabaseClient && isConfiguredClient) {
              const { error } = await supabaseClient.from('history').insert([
                  {
                      user_id: user.id,
                      input_text: prediction.inputText,
                      risk_category: prediction.riskCategory,
                      prediction_data: prediction, // Store the full JSON object
                  }
              ]);

              if (error) {
                  console.error("Supabase Save failed:", error);
              } else {
                   console.log("Supabase: Prediction saved successfully."); // DEBUG
              }
          }

          setCurrentPrediction(prediction);

        } catch (error) {
          console.error("Prediction/Save failed:", error);
        } finally {
          setIsLoading(false);
        }
      }
    }, [currentPage, user]);

    const handleSelectQueryFromHistory = useCallback((query) => {
      setCurrentPage("dashboard");
      setCurrentPrediction(query);
    }, []);

    // --- Render ---
    console.log(`App Status - Configured: ${isConfiguredClient}, Auth Loading: ${authLoading}, User: ${user ? user.displayName : 'None'}`); // DEBUG

    if (!isConfiguredClient) {
        return <SetupScreen />;
    }

    if (authLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-slate-50">
                <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
                <p className='ml-4 text-slate-600'>Checking user session...</p>
            </div>
        );
    }

    if (!user) {
      return (
        <LoginScreen
          onGoogleLogin={handleGoogleLogin}
          onManualLogin={handleManualLogin}
          onManualSignUp={handleManualSignUp}
          authError={authError}
        />
      );
    }

    return (
      <div className="flex h-screen bg-slate-50 font-sans text-slate-900">
        <Sidebar
          user={user}
          history={history}
          onSelectQuery={handleSelectQueryFromHistory}
          onLogout={handleLogout}
          onSetPage={handleSetPage}
          currentPage={currentPage}
          isSidebarOpen={isSidebarOpen}
          onToggleSidebar={toggleSidebar}
        />

        <div className="flex-1 flex flex-col overflow-hidden">
          <header className="flex items-center justify-between p-4 bg-white border-b border-slate-200 md:hidden shadow-sm z-10">
            <button onClick={toggleSidebar} className="text-slate-500 hover:text-slate-700">
              <Menu className="w-6 h-6" />
            </button>
            <h1 className="text-lg font-bold text-slate-800">ADR Tool</h1>
            {user.photoURL ? (
                <img src={user.photoURL} alt="User" className="w-8 h-8 rounded-full" />
            ) : (
                <UserCircle className="w-6 h-6 text-slate-400" />
            )}
          </header>

          <main className="flex-1 overflow-y-auto p-4 md:p-8">
            <MainDashboard
              currentPage={currentPage}
              currentPrediction={currentPrediction}
              isLoading={isLoading}
              onSubmit={handlePredictionSubmit}
            />
          </main>
        </div>
      </div>
    );
  }