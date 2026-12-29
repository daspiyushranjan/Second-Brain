"use client";

import { useState } from "react";
import {
  BookOpen,
  FileText,
  Database,
  Upload,
  Search,
  ArrowRight,
  Clock,
  Sparkles,
} from "lucide-react";
import {
  Card,
  Button,
  Badge,
  EmptyState,
  Modal,
  Drawer,
  FormField,
  Input,
  Textarea,
  Select,
  CardSkeleton,
  ErrorState,
} from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import { UploadDocumentInput, UploadDocumentSchema } from "@/types/schemas";

interface DocumentItem {
  id: string;
  title: string;
  fileType: string | null;
  fileUrl: string | null;
  fileSize: number | null;
  rawText: string | null;
  status: string;
  createdAt: string;
  _count?: {
    chunks: number;
  };
}

interface KnowledgeApiResponse {
  totalDocuments: number;
  totalChunks: number;
  documents: DocumentItem[];
}

export default function KnowledgePage() {
  const { data, loading, error, refetch } = useApi<KnowledgeApiResponse>("/api/knowledge");

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");

  // Upload Modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadData, setUploadData] = useState<UploadDocumentInput>({
    title: "",
    fileType: "markdown",
    rawText: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Detail Drawer state
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [isDeletingDoc, setIsDeletingDoc] = useState(false);

  // Ask Knowledge Base RAG state
  const [askQuery, setAskQuery] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const [askAnswer, setAskAnswer] = useState<{
    answer: string;
    chunks: Array<{ title: string; content: string; score: number }>;
  } | null>(null);

  const handleAskKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!askQuery.trim()) return;
    setIsAsking(true);
    try {
      const res = await fetch("/api/knowledge/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: askQuery }),
      });
      const json = await res.json();
      if (json.success) {
        setAskAnswer({
          answer: json.data.answer,
          chunks: json.data.relevantChunks,
        });
      } else {
        alert(json.error?.message || "Knowledge search query failed");
      }
    } catch {
      alert("Network error querying knowledge base");
    } finally {
      setIsAsking(false);
    }
  };

  const handleDeleteDocument = async (id: string) => {
    if (!confirm("Are you sure you want to delete this document from the knowledge base?")) return;
    setIsDeletingDoc(true);
    try {
      const res = await fetch(`/api/knowledge/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        setSelectedDoc(null);
        await refetch();
      } else {
        alert(json.error?.message || "Failed to delete document");
      }
    } catch {
      alert("Network error while deleting document");
    } finally {
      setIsDeletingDoc(false);
    }
  };

  const documents = data?.documents || [];
  const filteredDocuments = documents.filter((doc) => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    return (
      doc.title.toLowerCase().includes(query) ||
      (doc.rawText && doc.rawText.toLowerCase().includes(query))
    );
  });

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});

    const validation = UploadDocumentSchema.safeParse(uploadData);
    if (!validation.success) {
      const errMap: Record<string, string> = {};
      validation.error.errors.forEach((err) => {
        if (err.path[0]) errMap[err.path[0].toString()] = err.message;
      });
      setFormErrors(errMap);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(uploadData),
      });
      const json = await res.json();
      if (json.success) {
        setIsUploadOpen(false);
        setUploadData({ title: "", fileType: "markdown", rawText: "" });
        await refetch();
      } else {
        setFormErrors({ submit: json.error?.message || "Failed to upload document" });
      }
    } catch {
      setFormErrors({ submit: "Network error while uploading document" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 tracking-tight flex items-center gap-2">
            Centralized Knowledge Base
          </h1>
          <p className="text-xs text-surface-500 mt-1">
            Event memory powered by Supabase pgvector semantic search and RAG retrieval.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setIsUploadOpen(true)}
            icon={<Upload className="w-3.5 h-3.5" />}
          >
            Upload Document
          </Button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <CardSkeleton />
            <CardSkeleton />
          </div>
          <CardSkeleton />
        </div>
      )}

      {/* Error State */}
      {error && !loading && (
        <ErrorState
          title="Could not load knowledge items"
          message={error}
          onRetry={refetch}
        />
      )}

      {/* Main Content */}
      {!loading && !error && data && (
        <>
          {/* Summary Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-surface-500 uppercase tracking-wider">
                  Indexed Documents
                </p>
                <p className="text-2xl font-bold text-surface-900">{data.totalDocuments}</p>
                <p className="text-[10px] text-surface-400 mt-0.5">Stored in Supabase database</p>
              </div>
            </Card>

            <Card className="flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-surface-500 uppercase tracking-wider">
                  pgvector Chunks (1536d)
                </p>
                <p className="text-2xl font-bold text-surface-900">{data.totalChunks}</p>
                <p className="text-[10px] text-surface-400 mt-0.5">Vector embeddings for RAG retrieval</p>
              </div>
            </Card>
          </div>

          {/* Ask the Knowledge Base (RAG) */}
          <Card className="border-indigo-100 bg-gradient-to-br from-white via-indigo-50/20 to-brand-50/30">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-semibold text-surface-900">Ask the Knowledge Base (RAG)</h3>
              <Badge variant="purple" size="sm">Knowledge Agent</Badge>
            </div>
            <p className="text-xs text-surface-600 mb-3">
              Query event contracts, venue guidelines, and schedules. Answers are generated by the Knowledge Agent strictly from stored pgvector document chunks.
            </p>
            <form onSubmit={handleAskKnowledge} className="flex gap-2">
              <Input
                placeholder="e.g. What are the keynote speaking requirements or gold sponsor benefits?"
                value={askQuery}
                onChange={(e) => setAskQuery(e.target.value)}
                className="bg-white"
              />
              <Button type="submit" size="sm" isLoading={isAsking} icon={<Search className="w-3.5 h-3.5" />}>
                Ask Agent
              </Button>
            </form>

            {askAnswer && (
              <div className="mt-4 p-4 bg-white rounded-xl border border-indigo-100 shadow-xs space-y-3">
                <div>
                  <span className="text-[10px] font-semibold text-indigo-600 uppercase tracking-wider block mb-1">
                    Knowledge Agent Response
                  </span>
                  <p className="text-xs text-surface-800 leading-relaxed whitespace-pre-wrap font-sans">
                    {askAnswer.answer}
                  </p>
                </div>
                {askAnswer.chunks.length > 0 && (
                  <div className="pt-2 border-t border-surface-100">
                    <span className="text-[10px] text-surface-400 block mb-1">Retrieved Sources:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {askAnswer.chunks.map((c, i) => (
                        <span key={i} className="text-[10px] px-2 py-0.5 rounded bg-surface-100 text-surface-700">
                          {c.title} ({(c.score * 100).toFixed(0)}% match)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>

          {/* Search Bar & Document Roster */}
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4 pb-3 border-b border-surface-100">
              <div>
                <h3 className="text-base font-semibold text-surface-900">Event Knowledge Documents</h3>
                <p className="text-xs text-surface-500 mt-0.5">
                  Contracts, venue specifications, rules, schedules, and sponsorship agreements.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-surface-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search knowledge..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                />
              </div>
            </div>

            {filteredDocuments.length > 0 ? (
              <div className="divide-y divide-surface-100">
                {filteredDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    onClick={() => setSelectedDoc(doc)}
                    className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-surface-50/70 p-3 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-brand-600" />
                        <h4 className="text-sm font-semibold text-surface-900">{doc.title}</h4>
                        <Badge variant="default" size="sm">
                          {doc.fileType || "doc"}
                        </Badge>
                      </div>
                      <p className="text-xs text-surface-500 line-clamp-1 max-w-2xl">
                        {doc.rawText || "No text preview available"}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 self-end sm:self-auto">
                      <div className="text-right text-[11px] text-surface-400">
                        <span className="block font-medium text-surface-700">
                          {doc._count?.chunks ?? 0} Chunks
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(doc.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <Badge variant="success" size="sm" dot>
                        {doc.status}
                      </Badge>
                      <span className="text-xs text-brand-600 font-medium hidden sm:flex items-center gap-1">
                        Inspect <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={BookOpen}
                title="Knowledge Repository Ready"
                description={
                  searchQuery
                    ? `No knowledge documents matched query "${searchQuery}".`
                    : "No documentation or guidelines have been uploaded yet. Upload event guides, venue specs, or sponsor packages to empower the Knowledge Agent's semantic search."
                }
                actionText={searchQuery ? "Clear Search" : "Upload First Document"}
                onAction={searchQuery ? () => setSearchQuery("") : () => setIsUploadOpen(true)}
                endpoint="/api/knowledge"
              />
            )}
          </Card>
        </>
      )}

      {/* Upload Document Modal */}
      <Modal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        title="Add Knowledge Document"
        description="Ingest documentation into the Knowledge Agent's vector memory."
        maxWidth="lg"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setIsUploadOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleUploadSubmit} isLoading={isSubmitting}>
              Upload & Index
            </Button>
          </>
        }
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          {formErrors.submit && (
            <div className="p-3 text-xs bg-rose-50 text-rose-700 rounded-lg border border-rose-200">
              {formErrors.submit}
            </div>
          )}

          <FormField label="Document Title" required error={formErrors.title}>
            <Input
              placeholder="e.g. Venue Guidelines & Electrical Constraints"
              value={uploadData.title}
              onChange={(e) => setUploadData((prev) => ({ ...prev, title: e.target.value }))}
            />
          </FormField>

          <FormField label="Document Format" required error={formErrors.fileType}>
            <Select
              value={uploadData.fileType}
              onChange={(e) => setUploadData((prev) => ({ ...prev, fileType: e.target.value }))}
            >
              <option value="markdown">Markdown (.md)</option>
              <option value="text">Plain Text (.txt)</option>
              <option value="contract">Agreement / Contract</option>
              <option value="policy">Event Policy / FAQ</option>
            </Select>
          </FormField>

          <FormField
            label="Document Raw Content"
            required
            error={formErrors.rawText}
            helperText="Paste the full text of the document. The Knowledge Agent will chunk and generate 1536-dimensional embeddings into Supabase."
          >
            <Textarea
              rows={6}
              placeholder="Paste document text here..."
              value={uploadData.rawText}
              onChange={(e) => setUploadData((prev) => ({ ...prev, rawText: e.target.value }))}
            />
          </FormField>
        </form>
      </Modal>

      {/* Document Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedDoc)}
        onClose={() => setSelectedDoc(null)}
        title={selectedDoc?.title}
        subtitle={`Document Format: ${selectedDoc?.fileType || "Text"}`}
        width="lg"
        footer={
          <div className="flex items-center justify-between w-full">
            <Button
              size="sm"
              variant="destructive"
              isLoading={isDeletingDoc}
              onClick={() => selectedDoc && handleDeleteDocument(selectedDoc.id)}
            >
              Delete Document
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setSelectedDoc(null)}>
              Close
            </Button>
          </div>
        }
      >
        {selectedDoc && (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <Badge variant="success" dot size="md">
                Status: {selectedDoc.status}
              </Badge>
              <span className="text-xs text-surface-500">
                Created: {new Date(selectedDoc.createdAt).toLocaleString()}
              </span>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-1">
                Vector Indexing Status (pgvector)
              </span>
              <div className="p-3 bg-brand-50/60 rounded-lg border border-brand-200 text-xs text-brand-900 space-y-1">
                <div className="flex items-center justify-between">
                  <span>Knowledge Chunks:</span>
                  <span className="font-semibold">{selectedDoc._count?.chunks ?? 0} chunks</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Embedding Dimensions:</span>
                  <span className="font-mono">1536 (Cosine similarity enabled)</span>
                </div>
              </div>
            </div>

            <div>
              <span className="text-[11px] font-semibold text-surface-400 uppercase tracking-wider block mb-2">
                Raw Content Preview
              </span>
              <div className="p-4 bg-surface-50 rounded-xl border border-surface-200 text-xs text-surface-800 leading-relaxed font-mono whitespace-pre-wrap max-h-96 overflow-y-auto">
                {selectedDoc.rawText || "No content stored."}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
