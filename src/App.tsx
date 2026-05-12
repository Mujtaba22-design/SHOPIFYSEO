import React from 'react';
import { 
  Terminal, Download, Globe, Mail, CheckCircle2, 
  ChevronRight, Search, FileText, Layout, Zap, 
  Database, Users, BarChart3, Settings, MoreVertical,
  AlertTriangle, ArrowUpRight, Clock, Trash2, Send, LogOut, LogIn
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/src/lib/utils';
import { generateLeads, runFullAudit, type Lead, type AuditData } from '@/src/services/geminiService';
import { db, auth, googleProvider, signInWithPopup, onAuthStateChanged, type User } from '@/src/lib/firebase';
import { 
  collection, query, onSnapshot, addDoc, 
  updateDoc, doc, deleteDoc, serverTimestamp, orderBy, where 
} from 'firebase/firestore';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path
  };
  console.error('Firestore Error Detailed: ', JSON.stringify(errInfo));
  return errInfo;
}

export default function App() {
  const [user, setUser] = React.useState<User | null>(null);
  const [authLoading, setAuthLoading] = React.useState(true);
  const [niche, setNiche] = React.useState('');
  const [maxLeads, setMaxLeads] = React.useState('5');
  const [country, setCountry] = React.useState('USA');
  const [leads, setLeads] = React.useState<Lead[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<'leads' | 'audit' | 'outreach' | 'code'>('leads');
  const [selectedLead, setSelectedLead] = React.useState<Lead | null>(null);
  const [auditingId, setAuditingId] = React.useState<string | null>(null);

  // Auth State
  React.useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  const handleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error("Login failed", err);
    }
  };

  const handleLogout = () => auth.signOut();

  // Sync leads from Firestore
  React.useEffect(() => {
    if (!user) {
      setLeads([]);
      return;
    }
    const q = query(
      collection(db, 'leads'), 
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const leadsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        createdAt: doc.data().createdAt?.toDate(),
        updatedAt: doc.data().updatedAt?.toDate(),
      })) as Lead[];
      setLeads(leadsData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'leads');
    });
    return () => unsubscribe();
  }, [user]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!niche || loading || !user) return;
    setLoading(true);
    try {
      const results = await generateLeads(niche, parseInt(maxLeads), country);
      for (const lead of results) {
        try {
          await addDoc(collection(db, 'leads'), {
            ...lead,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            ownerId: user.uid // Track ownership for refined rules later
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'leads');
        }
      }
      setNiche('');
    } catch (err) {
      console.error("Search failed:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleRunAudit = async (lead: Lead) => {
    if (!lead.id || !user) return;
    setAuditingId(lead.id);
    try {
      const auditResult = await runFullAudit(lead);
      await updateDoc(doc(db, 'leads', lead.id), {
        status: 'Audited',
        updatedAt: serverTimestamp(),
        seoScore: auditResult.overallScore
      });
      await addDoc(collection(db, 'leads', lead.id, 'audits'), {
        ...auditResult,
        generatedAt: serverTimestamp()
      });
      setSelectedLead({ ...lead, status: 'Audited', audit: auditResult });
      setActiveTab('audit');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leads/${lead.id}`);
    } finally {
      setAuditingId(null);
    }
  };

  const updateStatus = async (leadId: string, status: Lead['status']) => {
    try {
      await updateDoc(doc(db, 'leads', leadId), {
        status,
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leads/${leadId}`);
    }
  };

  const deleteLead = async (leadId: string) => {
    if (confirm('Delete this lead?')) {
      try {
        await deleteDoc(doc(db, 'leads', leadId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `leads/${leadId}`);
      }
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-bento-bg flex items-center justify-center">
        <Zap className="w-12 h-12 text-bento-accent animate-pulse" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-bento-bg text-bento-text flex items-center justify-center p-6 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')]">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-md w-full bg-bento-card border border-bento-border p-10 rounded-3xl text-center space-y-8 shadow-2xl relative overflow-hidden"
        >
          <div className="absolute top-0 right-0 p-10 opacity-5">
            <Zap size={200} />
          </div>
          <div className="w-20 h-20 bg-bento-accent rounded-2xi mx-auto flex items-center justify-center shadow-[0_0_40px_rgba(59,130,246,0.4)]">
             <Zap className="text-white w-10 h-10" />
          </div>
          <div className="space-y-2">
            <h1 className="text-3xl font-black tracking-tighter">SEO HUNTER <span className="text-bento-accent">PRO</span></h1>
            <p className="text-slate-400 text-sm">Industrial-grade Shopify lead generation & automated SEO audits.</p>
          </div>
          <button 
            onClick={handleLogin}
            className="w-full bg-white text-black font-bold py-4 rounded-xl flex items-center justify-center gap-3 hover:bg-slate-100 transition-all active:scale-95 shadow-xl"
          >
            <LogIn size={20} /> Continue with Google
          </button>
          <p className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">SECURED BY FIREBASE CLOUD GEN 2</p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bento-bg text-bento-text font-sans flex">
      {/* SaaS Sidebar */}
      <nav className="w-20 lg:w-64 bg-bento-card border-r border-bento-border flex flex-col z-30 transition-all overflow-hidden shrink-0">
        <div className="p-6 flex items-center gap-3">
          <div className="w-8 h-8 lg:w-10 lg:h-10 bg-bento-accent rounded-lg flex items-center justify-center shadow-[0_0_20px_rgba(59,130,246,0.3)]">
            <Zap className="text-white w-5 h-5 lg:w-6 lg:h-6" />
          </div>
          <span className="hidden lg:block font-bold tracking-tighter text-lg">SEO HUNTER <span className="text-bento-accent">PRO</span></span>
        </div>

        <div className="flex-1 px-4 py-8 space-y-2">
          <SidebarItem 
            icon={<Database />} label="Market Leads" 
            active={activeTab === 'leads'} onClick={() => setActiveTab('leads')} 
          />
          <SidebarItem 
            icon={<BarChart3 />} label="Audit Engine" 
            active={activeTab === 'audit'} onClick={() => setActiveTab('audit')} 
          />
          <SidebarItem 
            icon={<Send />} label="Outreach Hub" 
            active={activeTab === 'outreach'} onClick={() => setActiveTab('outreach')} 
          />
          <div className="pt-8 opacity-20"><div className="h-px bg-bento-border" /></div>
          <SidebarItem 
            icon={<Terminal />} label="Python Engine" 
            active={activeTab === 'code'} onClick={() => setActiveTab('code')} 
          />
        </div>

        <div className="p-4 border-t border-bento-border">
          <SidebarItem icon={<Settings />} label="Settings" active={false} onClick={() => {}} />
          <SidebarItem icon={<LogOut />} label="Logout" active={false} onClick={handleLogout} />
        </div>
      </nav>

      {/* Main SaaS Content */}
      <main className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden relative">
        <header className="h-20 border-b border-bento-border flex items-center justify-between px-8 bg-bento-bg/80 backdrop-blur-md sticky top-0 z-20">
          <div className="flex items-center gap-4">
            <h2 className="text-lg font-bold capitalize">{activeTab.replace('-', ' ')}</h2>
            <div className="h-4 w-px bg-bento-border hidden sm:block" />
            <span className="hidden sm:inline text-xs text-bento-text-muted font-mono">{leads.length} LEADS ACTIVE</span>
          </div>
          <div className="flex gap-3">
             <button className="p-2 border border-bento-border rounded-lg hover:bg-slate-800 transition-colors">
               <Download className="w-4 h-4" />
             </button>
             <div className="flex items-center gap-2 px-3 py-1.5 bg-bento-accent/10 border border-bento-accent/20 rounded-lg">
                <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
                <span className="text-[10px] font-bold text-bento-accent uppercase tracking-widest">Live Sync: ACTIVE</span>
             </div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-8">
          <AnimatePresence mode="wait">
            {activeTab === 'leads' && (
              <motion.div key="leads" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                {/* Search Bar Bento */}
                <div className="grid grid-cols-12 gap-6">
                  <div className="col-span-12 lg:col-span-8 bg-bento-card border border-bento-border rounded-2xl p-6 shadow-xl">
                    <form onSubmit={handleSearch} className="flex flex-wrap lg:flex-nowrap gap-4 items-end">
                      <div className="flex-1 min-w-[200px] space-y-2">
                        <label className="text-[10px] uppercase font-bold text-bento-text-muted tracking-widest">Niche & Region</label>
                        <div className="flex gap-2">
                          <input 
                            type="text" value={niche} onChange={(e) => setNiche(e.target.value)}
                            placeholder="e.g. Luxury Watches"
                            className="flex-1 bg-bento-bg border border-slate-600 focus:border-bento-accent rounded-lg px-4 py-2.5 text-sm outline-none transition-colors"
                          />
                          <select 
                            value={country} onChange={(e) => setCountry(e.target.value)}
                            className="bg-bento-bg border border-slate-600 rounded-lg px-3 py-2.5 text-sm outline-none"
                          >
                            <option value="USA">USA</option>
                            <option value="UK">UK</option>
                            <option value="Australia">AU</option>
                          </select>
                        </div>
                      </div>
                      <div className="w-24 space-y-2">
                        <label className="text-[10px] uppercase font-bold text-bento-text-muted tracking-widest">Limit</label>
                        <input 
                          type="number" value={maxLeads} onChange={(e) => setMaxLeads(e.target.value)}
                          className="w-full bg-bento-bg border border-slate-600 rounded-lg px-4 py-2.5 text-sm outline-none"
                        />
                      </div>
                      <button 
                        disabled={loading}
                        className="bg-bento-accent hover:bg-blue-600 disabled:bg-slate-700 text-white font-bold px-8 py-2.5 rounded-lg text-sm transition-all flex items-center justify-center gap-2 group"
                      >
                        {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Search className="w-4 h-4 group-hover:scale-110" />}
                        {loading ? "SCANNING..." : "HUNT LEADS"}
                      </button>
                    </form>
                  </div>

                  <div className="col-span-12 lg:col-span-4 bg-linear-to-br from-bento-accent/20 to-transparent border border-bento-accent/30 rounded-2xl p-6 flex flex-col justify-between">
                     <div className="space-y-1">
                        <span className="text-[10px] font-bold text-bento-accent uppercase tracking-widest">Engine Tip</span>
                        <p className="text-xs text-slate-300 leading-relaxed italic">
                          "Foundry analysis shows ${niche || 'current niche'} leads have 40% higher conversion when mentioning H1 missing tags."
                        </p>
                     </div>
                     <div className="flex gap-2">
                        <span className="px-2 py-1 bg-bento-accent/20 text-bento-accent rounded text-[9px] font-bold">SMART HOOKS ON</span>
                     </div>
                  </div>
                </div>

                {/* Lead Pipeline */}
                <div className="bg-bento-card border border-bento-border rounded-2xl overflow-hidden shadow-2xl">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-sans text-xs">
                      <thead>
                        <tr className="border-b border-bento-border bg-slate-900/50">
                          <th className="p-6 text-bento-text-muted font-bold tracking-widest uppercase text-[10px]">Store & Niche</th>
                          <th className="p-6 text-bento-text-muted font-bold tracking-widest uppercase text-[10px]">Email</th>
                          <th className="p-6 text-bento-text-muted font-bold tracking-widest uppercase text-[10px]">SEO Score</th>
                          <th className="p-6 text-bento-text-muted font-bold tracking-widest uppercase text-[10px]">Status</th>
                          <th className="p-6 text-bento-text-muted font-bold tracking-widest uppercase text-[10px] text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-bento-border">
                        {leads.length > 0 ? leads.map((lead) => (
                          <tr key={lead.id} className="hover:bg-slate-800/30 transition-colors group">
                            <td className="p-6">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 bg-slate-800 rounded flex items-center justify-center text-bento-accent">
                                  <Globe className="w-4 h-4" />
                                </div>
                                <div className="space-y-0.5">
                                  <span className="text-sm font-bold block text-white">{lead.url.replace('https://', '')}</span>
                                  <span className="text-[10px] text-bento-text-muted uppercase font-mono">{lead.niche} // {lead.country}</span>
                                </div>
                              </div>
                            </td>
                            <td className="p-6">
                              <span className="text-bento-accent font-mono">{lead.email}</span>
                            </td>
                            <td className="p-6">
                              {lead.seoScore ? (
                                <div className="flex items-center gap-2">
                                  <div className="w-24 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                     <div className={cn("h-full", lead.seoScore < 50 ? 'bg-red-500' : lead.seoScore < 80 ? 'bg-yellow-500' : 'bg-green-500')} style={{ width: `${lead.seoScore}%` }} />
                                  </div>
                                  <span className="font-bold">{lead.seoScore}%</span>
                                </div>
                              ) : (
                                <span className="text-slate-600">—</span>
                              )}
                            </td>
                            <td className="p-6">
                               <select 
                                 value={lead.status}
                                 onChange={(e) => updateStatus(lead.id!, e.target.value as Lead['status'])}
                                 className={cn(
                                   "px-3 py-1 rounded-full text-[10px] font-bold border outline-none",
                                   lead.status === 'New' && "bg-blue-500/10 text-blue-400 border-blue-500/20",
                                   lead.status === 'Audited' && "bg-purple-500/10 text-purple-400 border-purple-500/20",
                                   lead.status === 'Contacted' && "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
                                   lead.status === 'Interested' && "bg-green-500/10 text-green-400 border-green-500/20",
                                 )}
                               >
                                 <option value="New">New</option>
                                 <option value="Audited">Audited</option>
                                 <option value="Contacted">Contacted</option>
                                 <option value="Replied">Replied</option>
                                 <option value="Interested">Interested</option>
                                 <option value="Closed">Closed</option>
                               </select>
                            </td>
                            <td className="p-6 text-right">
                               <div className="flex justify-end gap-2">
                                 <button 
                                   onClick={() => handleRunAudit(lead)}
                                   disabled={auditingId === lead.id}
                                   className="p-2 border border-bento-border rounded-lg hover:border-bento-accent transition-colors disabled:opacity-50"
                                   title="Run AI Audit"
                                 >
                                   {auditingId === lead.id ? <Zap className="w-4 h-4 animate-spin text-bento-accent" /> : <BarChart3 className="w-4 h-4" />}
                                 </button>
                                 <button 
                                   onClick={() => { setSelectedLead(lead); setActiveTab('outreach'); }}
                                   className="p-2 border border-bento-border rounded-lg hover:border-bento-accent transition-colors"
                                   title="Outreach"
                                 >
                                   <Send className="w-4 h-4" />
                                 </button>
                                 <button 
                                   onClick={() => deleteLead(lead.id!)}
                                   className="p-2 border border-bento-border rounded-lg hover:border-red-500/50 hover:text-red-500 transition-colors"
                                 >
                                   <Trash2 className="w-4 h-4" />
                                 </button>
                               </div>
                            </td>
                          </tr>
                        )) : (
                          <tr>
                            <td colSpan={5} className="p-24 text-center">
                              <Database className="w-12 h-12 text-slate-800 mx-auto mb-4" />
                              <p className="text-slate-600 font-medium font-mono">NO LEADS CAPTURED</p>
                              <p className="text-xs text-slate-700 mt-2">Enter a niche and Hunt to populate pipeline.</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'audit' && (
              <motion.div key="audit" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="space-y-6">
                 {selectedLead ? (
                   <div className="grid grid-cols-12 gap-6">
                      {/* Left: Score Card */}
                      <div className="col-span-12 lg:col-span-4 space-y-6">
                        <div className="bg-bento-card border border-bento-border rounded-2xl p-8 text-center shadow-xl">
                          <span className="text-[10px] uppercase font-bold tracking-widest text-bento-text-muted mb-4 block">SEO Proficiency Score</span>
                          <div className="relative inline-block">
                             <div className="w-48 h-48 rounded-full border-8 border-slate-800 flex items-center justify-center">
                                <div className="text-6xl font-black text-bento-accent">{selectedLead.seoScore || '0'}</div>
                             </div>
                             <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-4 py-1 bg-bento-accent text-white rounded-full text-[10px] font-bold">HEALTH: {selectedLead.seoScore && selectedLead.seoScore > 70 ? 'GOOD' : 'CRITICAL'}</div>
                          </div>
                          <div className="mt-8 grid grid-cols-2 gap-4">
                             <div className="p-3 bg-slate-900 border border-bento-border rounded-xl">
                               <span className="text-[9px] text-slate-500 block uppercase mb-1">Technical</span>
                               <span className="font-bold text-sm">{selectedLead.audit?.technicalScore || '0'}%</span>
                             </div>
                             <div className="p-3 bg-slate-900 border border-bento-border rounded-xl">
                               <span className="text-[9px] text-slate-500 block uppercase mb-1">Content</span>
                               <span className="font-bold text-sm">{selectedLead.audit?.contentScore || '0'}%</span>
                             </div>
                          </div>
                        </div>

                        <div className="bg-bento-card border border-bento-border rounded-2xl p-6 space-y-4 shadow-xl">
                           <span className="text-[10px] uppercase font-bold tracking-widest text-bento-text-muted block">Outreach Hooks</span>
                           <div className="space-y-2">
                             {selectedLead.audit?.outreachHooks.map((hook, i) => (
                               <div key={i} className="p-3 bg-slate-900/50 border border-bento-border rounded-lg text-xs leading-relaxed flex gap-3 text-slate-300">
                                 <ArrowUpRight className="w-4 h-4 text-bento-accent shrink-0" />
                                 "{hook}"
                               </div>
                             ))}
                           </div>
                        </div>
                      </div>

                      {/* Right: Detailed Analysis */}
                      <div className="col-span-12 lg:col-span-8 space-y-6">
                         <div className="bg-bento-card border border-bento-border rounded-2xl p-8 shadow-xl">
                            <div className="flex justify-between items-start mb-8">
                               <div>
                                  <h3 className="text-2xl font-bold">{selectedLead.url.replace('https://', '')}</h3>
                                  <span className="text-xs text-bento-text-muted font-mono uppercase tracking-widest shrink-0">Automated Technical Breakdown</span>
                               </div>
                               <button 
                                 onClick={() => setActiveTab('outreach')}
                                 className="px-6 py-2 bg-bento-accent text-white rounded-lg font-bold text-xs flex items-center gap-2"
                               >
                                 <Send className="w-3 h-3" /> PREPARE EMAIL
                               </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-6">
                               <AuditItem label="Broken Links" status={selectedLead.audit?.issues.brokenLinks ? 'fail' : 'pass'} />
                               <AuditItem label="Missing H1 Titles" status={selectedLead.audit?.issues.missingH1 ? 'fail' : 'pass'} />
                               <AuditItem label="Canonical Errors" status={selectedLead.audit?.issues.canonicalIssues ? 'fail' : 'pass'} />
                               <AuditItem label="Image ALT Missing" status={selectedLead.audit?.issues.imageAltMissing ? 'fail' : 'pass'} />
                               <AuditItem label="Schema Implementation" status={selectedLead.audit?.issues.schemaDetected ? 'pass' : 'fail'} />
                               <AuditItem label="Thin Content Detection" status={selectedLead.audit?.issues.thinContent ? 'fail' : 'pass'} />
                               <div className="col-span-full border-t border-bento-border pt-6 mt-4">
                                  <div className="flex items-center justify-between">
                                     <div className="flex items-center gap-3">
                                        <Clock className="w-5 h-5 text-bento-text-muted" />
                                        <span className="text-sm font-bold">Estimated Page Speed</span>
                                     </div>
                                     <span className={cn(
                                       "px-3 py-1 rounded-lg text-[10px] font-bold",
                                       selectedLead.audit?.issues.pageSpeed === 'Fast' ? 'bg-green-500/10 text-green-500' : 'bg-yellow-500/10 text-yellow-500'
                                     )}>
                                       {selectedLead.audit?.issues.pageSpeed || 'UNKNOWN'}
                                     </span>
                                  </div>
                               </div>
                            </div>

                            <div className="mt-12 p-6 bg-slate-900/50 border border-bento-border rounded-2xl">
                               <h4 className="text-xs uppercase font-bold text-bento-accent mb-4 tracking-widest">Loom Audit Talking Points</h4>
                               <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  {selectedLead.audit?.loomTalkingPoints.map((point, i) => (
                                    <div key={i} className="flex gap-3 text-xs text-slate-400">
                                      <span className="text-bento-accent font-bold">•</span>
                                      {point}
                                    </div>
                                  ))}
                               </div>
                            </div>
                         </div>
                      </div>
                   </div>
                 ) : (
                   <div className="h-[60vh] flex flex-col items-center justify-center text-center">
                     <BarChart3 className="w-16 h-16 text-slate-800 mb-6" />
                     <h3 className="text-xl font-bold">NO AUDIT SELECTED</h3>
                     <p className="text-slate-600 max-w-sm mt-2">Go to Market Leads and click the audit icon to initiate clinical analysis on any site.</p>
                   </div>
                 )}
              </motion.div>
            )}

            {activeTab === 'outreach' && (
              <motion.div key="outreach" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="max-w-4xl mx-auto space-y-6">
                {selectedLead ? (
                  <div className="bg-bento-card border border-bento-border rounded-2xl shadow-2xl overflow-hidden">
                    <div className="p-8 border-b border-bento-border bg-slate-900/50 flex justify-between items-center">
                       <div>
                          <span className="text-[10px] uppercase font-bold text-bento-accent tracking-widest">AI Content Generation</span>
                          <h3 className="text-xl font-bold mt-1">Smart Outreach Template</h3>
                       </div>
                       <div className="flex gap-2">
                         <button className="px-4 py-2 border border-bento-border rounded-lg text-xs font-bold hover:bg-slate-800 transition-colors">COPY BODY</button>
                         <button className="px-6 py-2 bg-bento-accent text-white rounded-lg text-xs font-bold shadow-lg shadow-blue-600/20">SEND VIA CRM</button>
                       </div>
                    </div>
                    <div className="p-8 space-y-8">
                       <div className="space-y-3">
                          <label className="text-[10px] uppercase font-bold text-bento-text-muted">Subject Options</label>
                          <div className="flex flex-wrap gap-2">
                             {selectedLead.audit?.subjectLines.map((s, i) => (
                               <div key={i} className="px-3 py-2 bg-bento-bg border border-bento-border rounded-lg text-xs hover:border-bento-accent cursor-pointer transition-colors">
                                 {s}
                               </div>
                             ))}
                          </div>
                       </div>
                       <div className="space-y-3">
                          <label className="text-[10px] uppercase font-bold text-bento-text-muted">Email Body</label>
                          <div className="w-full bg-slate-950 border border-bento-border rounded-xl p-8 font-serif text-lg leading-relaxed text-slate-300 whitespace-pre-wrap min-h-[400px]">
                            {selectedLead.audit?.personalizedEmail || "Audit first to generate outreach..."}
                          </div>
                       </div>
                    </div>
                  </div>
                ) : (
                  <div className="h-[60vh] flex flex-col items-center justify-center text-center">
                    <Send className="w-16 h-16 text-slate-800 mb-6" />
                    <h3 className="text-xl font-bold">PICK A LEAD FOR OUTREACH</h3>
                    <p className="text-slate-600 max-w-sm mt-2">Personalized email templates are generated automatically after an audit is completed.</p>
                  </div>
                )}
              </motion.div>
            )}

            {activeTab === 'code' && (
              <motion.div key="code" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                <div className="flex justify-between items-center bg-bento-card border border-bento-border p-6 rounded-2xl">
                   <div className="flex items-center gap-4">
                     <div className="w-10 h-10 bg-green-500/10 rounded-lg flex items-center justify-center border border-green-500/20">
                        <Terminal className="text-green-500 w-6 h-6" />
                     </div>
                     <div>
                       <h3 className="font-bold">Python Scraping Core</h3>
                       <p className="text-xs text-bento-text-muted font-mono">shopify_lead_gen.py // v1.2.0-STABLE</p>
                     </div>
                   </div>
                   <a href="/shopify_lead_gen.py" download className="bg-bento-accent text-white px-6 py-2 rounded-lg font-bold text-xs">DOWNLOAD SOURCE</a>
                </div>
                <div className="bg-black border border-bento-border rounded-2xl p-8 font-mono text-xs overflow-auto max-h-[500px] shadow-2xl">
                   <pre className="text-slate-500 leading-relaxed">
{`# ---------------------------------------------------------
# SHOPIFY LEAD GEN PRO // SCRAPING & AUDIT CORE
# ---------------------------------------------------------

import requests
from bs4 import BeautifulSoup
import re
import csv
import time
import pandas as pd

# This script performs the clinical detection of Shopify sites
# by analyzing source signatures and network headers.

def is_shopify(html):
    # Verify via CDN links and manifest signatures
    indicators = ['cdn.shopify.com', 'Shopify.shop', 'myshopify.com']
    return any(ind in html for ind in indicators)

# Full execution logic for search, scraping, and verification
# is provided in the root shopify_lead_gen.py file.
`}
                   </pre>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Audit Progress Overlay */}
      <AnimatePresence>
        {auditingId && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center"
          >
             <div className="bg-bento-card border border-bento-border p-12 rounded-3xl text-center max-w-sm space-y-6 shadow-[0_0_50px_rgba(59,130,246,0.3)]">
                <div className="relative">
                   <Zap className="w-16 h-16 text-bento-accent mx-auto animate-pulse" />
                   <div className="absolute inset-0 bg-bento-accent blur-2xl opacity-20" />
                </div>
                <div className="space-y-1">
                   <h3 className="text-xl font-bold uppercase tracking-tighter">Running Clinical Audit</h3>
                   <p className="text-xs text-bento-text-muted font-mono">Analyzing {leads.find(l => l.id === auditingId)?.url.replace('https://', '')}</p>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                   <motion.div 
                     className="h-full bg-bento-accent"
                     animate={{ width: ['0%', '40%', '60%', '95%'] }}
                     transition={{ duration: 5, repeat: Infinity }}
                   />
                </div>
                <div className="space-y-1 text-[9px] font-mono text-slate-500 uppercase">
                   <p>Scraping meta data...</p>
                   <p>Verifying schema.org data...</p>
                   <p>Analyzing content density...</p>
                </div>
             </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SidebarItem({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active: boolean, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-4 p-3 rounded-xl transition-all relative group",
        active ? "text-bento-accent" : "text-slate-600 hover:text-slate-400"
      )}
    >
      <div className={cn("shrink-0 transition-transform group-hover:scale-110", active ? "text-bento-accent" : "text-current")}>
        {React.isValidElement(icon) ? React.cloneElement(icon as React.ReactElement<any>, { size: 20 }) : icon}
      </div>
      <span className={cn("hidden lg:block font-bold text-sm tracking-tight transition-all", active ? "text-bento-text" : "text-current")}>
        {label}
      </span>
      {active && <motion.div layoutId="nav-glow" className="absolute -inset-1 bg-bento-accent/10 blur-xl rounded-xl -z-10" />}
      {active && <motion.div layoutId="nav-border" className="absolute left-[-16px] w-[3px] h-8 bg-bento-accent rounded-r-full" />}
    </button>
  );
}

function AuditItem({ label, status }: { label: string, status: 'pass' | 'fail' }) {
  return (
    <div className="flex items-center justify-between border-b border-bento-border/40 py-3">
       <span className="text-sm text-slate-400">{label}</span>
       <div className="flex items-center gap-2">
          {status === 'pass' ? (
            <div className="flex items-center gap-1.5 text-green-500">
               <CheckCircle2 className="w-3 h-3" />
               <span className="text-[10px] font-bold uppercase tracking-widest">Optimized</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-red-500">
               <AlertTriangle className="w-3 h-3" />
               <span className="text-[10px] font-bold uppercase tracking-widest">Issue Detected</span>
            </div>
          )}
       </div>
    </div>
  );
}
