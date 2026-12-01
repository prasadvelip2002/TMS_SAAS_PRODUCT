"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/api";
import { ProtoTable, Td } from "@/components/PrototypeUI";
import {
  Search, Grid, List, RefreshCw, Activity, Loader2, X,
  CheckCircle2, Clock, MessageSquare, ExternalLink, Tag
} from "lucide-react";

export default function AutomationPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [statusFilter, setStatusFilter] = useState<"All" | "Pending" | "Processed">("All");
  const [typeFilter, setTypeFilter] = useState<string>("All");
  const [markingId, setMarkingId] = useState<number | null>(null);

  const uniqueTypes = Array.from(new Set(logs.map((l) => l.type).filter(Boolean))) as string[];
  const totalCount = logs.length;
  const pendingCount = logs.filter((l) => !l.isRead).length;
  const processedCount = logs.filter((l) => l.isRead).length;

  const filteredLogs = logs.filter((log) => {
    if (statusFilter === "Pending" && log.isRead) return false;
    if (statusFilter === "Processed" && !log.isRead) return false;
    if (typeFilter !== "All" && log.type !== typeFilter) return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      log.title?.toLowerCase().includes(q) ||
      log.message?.toLowerCase().includes(q) ||
      log.type?.toLowerCase().includes(q) ||
      log.entityId?.toString().toLowerCase().includes(q) ||
      (log.isRead ? "processed" : "pending").includes(q)
    );
  });

  const handleMarkProcessed = async (id: number) => {
    setMarkingId(id);
    try {
      await fetchApi(`/Notifications/MarkAsRead/${id}`, { method: "PUT" });
      setLogs((prev) => prev.map((l) => (l.id === id ? { ...l, isRead: true } : l)));
    } catch (error) {
      console.error("Failed to mark log as processed:", error);
    } finally {
      setMarkingId(null);
    }
  };

  const getEntityHref = (type?: string, entityId?: number | string | null) => {
    if (!entityId) return null;
    const t = (type || "").toLowerCase();
    if (t.includes("approval")) return "/approvals";
    if (t.includes("settlement") || t.includes("payment") || t.includes("advance")) return "/payments/settlements";
    if (t.includes("indent")) return "/trips/indents";
    if (t.includes("trip") || t.includes("pod") || t.includes("tracking")) return `/trips/${entityId}/tracking`;
    return null;
  };

  const loadData = async (isManualRefresh = false) => {
    if (!isManualRefresh) setLoading(true);
    else setIsRefreshing(true);
    
    try {
      const data = await fetchApi("/Notifications");
      setLogs(data);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
    // Poll every 30 seconds
    const interval = setInterval(() => loadData(true), 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="relative h-full flex flex-col">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-[20px] shrink-0">
        <div>
          <h1 className="font-disp font-bold text-xl sm:text-2xl md:text-[28px] text-slate-900 tracking-tight leading-tight">Daily Scheduler & Automation Logs</h1>
          <p className="text-xs sm:text-[14px] text-slate-500 mt-1 font-medium flex items-center gap-2">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            Real-time view of background worker activities (e.g., WhatsApp Reminders, Approvals)
          </p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
          <Link
            href="/notifications"
            className="bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-[13px] font-bold transition-all shadow-sm flex items-center gap-2"
          >
            <MessageSquare className="w-4 h-4" />
            <span>WhatsApp Hub</span>
          </Link>

          <button 
            onClick={() => loadData(true)}
            disabled={isRefreshing}
            className="bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-[13px] font-bold transition-all shadow-sm flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="truncate">Refresh Logs</span>
          </button>

          <div className="relative flex-1 sm:flex-initial flex items-center min-w-[160px]">
            <Search className="w-[16px] h-[16px] text-slate-400 absolute left-[14px] top-1/2 -translate-y-1/2" />
            <input 
              type="text" 
              placeholder="Search logs..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-[220px] h-[38px] sm:h-[42px] bg-white border border-slate-200 rounded-[12px] pl-[40px] pr-[32px] text-xs sm:text-[14px] outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all shadow-sm"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")}
                className="text-slate-400 hover:text-slate-600 absolute right-[10px] top-1/2 -translate-y-1/2 p-0.5"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          
          <div className="hidden sm:flex bg-white border border-slate-200 rounded-[12px] p-1 shadow-sm">
            <button
              onClick={() => setViewMode("list")}
              title="Table View"
              className={`p-1.5 rounded-[8px] transition-colors ${viewMode === "list" ? "bg-slate-100 text-slate-800 shadow-sm" : "text-slate-400 hover:text-slate-800"}`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("grid")}
              title="Card Grid View"
              className={`p-1.5 rounded-[8px] transition-colors ${viewMode === "grid" ? "bg-slate-100 text-slate-800 shadow-sm" : "text-slate-400 hover:text-slate-800"}`}
            >
              <Grid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4 shrink-0">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Total Events</span>
            <Activity className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5">{totalCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Background worker audit trail</div>
        </div>
        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === "Pending" ? "All" : "Pending")}
          className={`text-left border rounded-2xl p-4 shadow-sm transition-all ${
            statusFilter === "Pending" ? "bg-amber-50 border-amber-300 ring-2 ring-amber-400/20" : "bg-white border-slate-200/80 hover:border-amber-200"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Pending Review</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className={`text-2xl font-bold mt-1.5 ${pendingCount > 0 ? "text-amber-600" : "text-slate-900"}`}>{pendingCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Unacknowledged scheduler alerts</div>
        </button>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Processed</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1.5">{processedCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Reviewed &amp; acknowledged</div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span>Event Types</span>
            <Tag className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5">{uniqueTypes.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Active automation categories</div>
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "All", label: `All (${totalCount})` },
            { id: "Pending", label: `Pending (${pendingCount})` },
            { id: "Processed", label: `Processed (${processedCount})` },
          ].map((chip) => (
            <button
              key={chip.id}
              onClick={() => setStatusFilter(chip.id as any)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                statusFilter === chip.id
                  ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {uniqueTypes.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Category:</span>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-blue-500"
            >
              <option value="All">All Categories</option>
              {uniqueTypes.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* LOGS CONTAINER */}
      <div className="bg-white border border-slate-200 rounded-[16px] overflow-hidden shadow-sm flex-1 flex flex-col relative">
        {isRefreshing && (
          <div className="absolute top-0 left-0 w-full h-1 bg-slate-100 overflow-hidden z-10">
            <div className="h-full bg-blue-500 animate-progress"></div>
          </div>
        )}
        
        {viewMode === "list" ? (
          <div className="overflow-auto flex-1 custom-table-scroll touch-scroll">
            <ProtoTable headers={["TIMESTAMP", "CATEGORY", "TITLE", "MESSAGE", "ENTITY ID", "STATUS", "ACTION"]}>
              {loading && logs.length === 0 ? (
                <tr>
                  <Td colSpan={7} className="text-center py-16">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <Loader2 className="w-10 h-10 mb-3 animate-spin text-slate-300" />
                      <span className="text-[14px] font-medium">Loading automation logs...</span>
                    </div>
                  </Td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <Td colSpan={7} className="text-center py-20">
                    <div className="flex flex-col items-center justify-center">
                      <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4 border border-slate-100">
                        <Activity className="w-8 h-8 text-slate-300" />
                      </div>
                      <h3 className="text-[16px] font-bold text-slate-800 mb-1">
                        {searchQuery || statusFilter !== "All" || typeFilter !== "All" ? "No matching logs found" : "No System Logs"}
                      </h3>
                      <p className="text-[14px] text-slate-500 max-w-sm mx-auto">
                        {searchQuery || statusFilter !== "All" || typeFilter !== "All"
                          ? "Try clearing your search or status/category filters."
                          : "The background workers haven't generated any logs yet."}
                      </p>
                      {(searchQuery || statusFilter !== "All" || typeFilter !== "All") && (
                        <button
                          onClick={() => { setSearchQuery(""); setStatusFilter("All"); setTypeFilter("All"); }}
                          className="mt-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-4 py-2 rounded-xl text-xs transition-all"
                        >
                          Reset All Filters
                        </button>
                      )}
                    </div>
                  </Td>
                </tr>
              ) : (
                filteredLogs.map(log => {
                  const href = getEntityHref(log.type, log.entityId);
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0">
                      <Td className="font-mono text-[12px] font-semibold text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </Td>
                      <Td>
                        <span className="px-[8px] py-[3px] bg-slate-100 text-slate-600 rounded-[6px] text-[10px] font-bold uppercase tracking-widest border border-slate-200/60">
                          {log.type}
                        </span>
                      </Td>
                      <Td className="font-bold text-[13px] text-slate-800">{log.title}</Td>
                      <Td className="text-[13px] text-slate-600 max-w-[380px] truncate" title={log.message}>{log.message}</Td>
                      <Td className="font-mono text-[13px] font-semibold text-slate-600">
                        {log.entityId ? (
                          href ? (
                            <Link href={href} className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 hover:underline">
                              #{log.entityId} <ExternalLink className="w-3 h-3" />
                            </Link>
                          ) : (
                            `#${log.entityId}`
                          )
                        ) : "—"}
                      </Td>
                      <Td>
                        {log.isRead ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-600 font-bold text-[12px]">
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
                            Processed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-amber-600 font-bold text-[12px]">
                            <div className="w-1.5 h-1.5 rounded-full bg-amber-500"></div>
                            Pending
                          </span>
                        )}
                      </Td>
                      <Td>
                        {!log.isRead ? (
                          <button
                            onClick={() => handleMarkProcessed(log.id)}
                            disabled={markingId === log.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-bold border border-blue-200/60 transition-colors disabled:opacity-50"
                          >
                            {markingId === log.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                            Acknowledge
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium">Done</span>
                        )}
                      </Td>
                    </tr>
                  );
                })
              )}
            </ProtoTable>
          </div>
        ) : (
          <div className="p-4 sm:p-6 overflow-auto flex-1">
            {loading && logs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                <Loader2 className="w-10 h-10 mb-3 animate-spin text-slate-300" />
                <span className="text-[14px] font-medium">Loading automation logs...</span>
              </div>
            ) : filteredLogs.length === 0 ? (
              <div className="text-center py-16 text-slate-500 text-sm font-medium">No matching logs found.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredLogs.map((log) => {
                  const href = getEntityHref(log.type, log.entityId);
                  return (
                    <div key={log.id} className="border border-slate-200 rounded-2xl p-4 bg-white hover:shadow-md transition-all flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md text-[10px] font-bold uppercase tracking-wider border border-slate-200/60">
                            {log.type}
                          </span>
                          {log.isRead ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-[11px]">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Processed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-600 font-bold text-[11px]">
                              <Clock className="w-3.5 h-3.5" /> Pending
                            </span>
                          )}
                        </div>
                        <h3 className="font-bold text-slate-900 text-sm mb-1">{log.title}</h3>
                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">{log.message}</p>
                      </div>
                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-slate-400">{new Date(log.createdAt).toLocaleString()}</span>
                        <div className="flex items-center gap-2">
                          {log.entityId && href && (
                            <Link href={href} className="font-mono font-bold text-blue-600 hover:underline flex items-center gap-1">
                              #{log.entityId} <ExternalLink className="w-3 h-3" />
                            </Link>
                          )}
                          {!log.isRead && (
                            <button
                              onClick={() => handleMarkProcessed(log.id)}
                              disabled={markingId === log.id}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold border border-blue-200/60 disabled:opacity-50"
                            >
                              {markingId === log.id ? "..." : "Acknowledge"}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
