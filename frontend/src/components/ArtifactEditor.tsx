/**
 * ArtifactEditor
 *
 * Live-editing surface for a research artifact (report / paper draft).
 *
 * Features:
 *  - Three view modes: Preview, Edit, and Split (editor + live preview side-by-side)
 *  - Editable title + markdown body
 *  - Auto-tracks unsaved changes, supports Ctrl/Cmd+S to save
 *  - Saves via PUT /api/artifacts/:id (existing backend endpoint)
 *  - Export to .docx, and Revert-to-saved
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
    FileText,
    Download,
    Pencil,
    Eye,
    Columns2,
    Save,
    Loader2,
    RotateCcw,
    X,
    Check,
} from 'lucide-react';
import { artifactsApi, type Artifact } from '../lib/api';
import { cn, formatRelativeTime, downloadBlob } from '../lib/utils';

type ViewMode = 'preview' | 'edit' | 'split';

interface ArtifactEditorProps {
    artifact: Artifact;
    onClose: () => void;
    onSaved?: (updated: Artifact) => void;
}

export function ArtifactEditor({ artifact, onClose, onSaved }: ArtifactEditorProps) {
    const [mode, setMode] = useState<ViewMode>('preview');
    const [title, setTitle] = useState(artifact.title);
    const [content, setContent] = useState(artifact.content_markdown);
    const [saving, setSaving] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [justSaved, setJustSaved] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Track last-known-saved values so Dirty detection is reliable even after saves
    const [savedTitle, setSavedTitle] = useState(artifact.title);
    const [savedContent, setSavedContent] = useState(artifact.content_markdown);
    const [version, setVersion] = useState(artifact.version);
    const [updatedAt, setUpdatedAt] = useState(artifact.updated_at);

    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // When the selected artifact changes, reset all state
    useEffect(() => {
        setTitle(artifact.title);
        setContent(artifact.content_markdown);
        setSavedTitle(artifact.title);
        setSavedContent(artifact.content_markdown);
        setVersion(artifact.version);
        setUpdatedAt(artifact.updated_at);
        setMode('preview');
        setError(null);
    }, [artifact.id]);

    const isDirty = title !== savedTitle || content !== savedContent;

    const handleSave = async () => {
        if (!isDirty || saving) return;
        setSaving(true);
        setError(null);
        try {
            const payload: { title?: string; content_markdown?: string } = {};
            if (title !== savedTitle) payload.title = title;
            if (content !== savedContent) payload.content_markdown = content;

            const { data } = await artifactsApi.update(artifact.id, payload);
            setSavedTitle(data.title);
            setSavedContent(data.content_markdown);
            setTitle(data.title);
            setContent(data.content_markdown);
            setVersion(data.version);
            setUpdatedAt(data.updated_at);
            setJustSaved(true);
            setTimeout(() => setJustSaved(false), 1800);
            onSaved?.(data);
        } catch (err: any) {
            console.error('Save failed:', err);
            setError(err?.response?.data?.detail || 'Failed to save changes.');
        } finally {
            setSaving(false);
        }
    };

    const handleRevert = () => {
        setTitle(savedTitle);
        setContent(savedContent);
        setError(null);
    };

    const handleExport = async () => {
        setExporting(true);
        try {
            const response = await artifactsApi.exportDocx(artifact.id);
            downloadBlob(response.data, `${title || 'artifact'}.docx`);
        } catch (err) {
            console.error('Export failed:', err);
            setError('Export failed.');
        } finally {
            setExporting(false);
        }
    };

    // Ctrl/Cmd+S -> save
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                void handleSave();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [handleSave]);

    // Useful metric for the status bar
    const wordCount = useMemo(
        () => (content.trim() ? content.trim().split(/\s+/).length : 0),
        [content]
    );

    const showEditor = mode !== 'preview';
    const showPreview = mode !== 'edit';

    return (
        <div className="absolute inset-0 flex flex-col bg-white/50 backdrop-blur-sm">
            {/* Header */}
            <div className="p-4 border-b border-indigo-500/10 flex items-center justify-between gap-4 bg-white/80 backdrop-blur-md sticky top-0 z-10">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="p-2 bg-indigo-50 rounded-lg shrink-0">
                        <FileText className="w-5 h-5 text-indigo-600" />
                    </div>
                    <div className="min-w-0 flex-1">
                        {mode === 'preview' ? (
                            <h3 className="font-bold text-slate-900 line-clamp-1">{title}</h3>
                        ) : (
                            <input
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Untitled artifact"
                                className="w-full font-bold text-slate-900 bg-transparent border-b border-transparent focus:border-indigo-300 focus:outline-none py-0.5"
                            />
                        )}
                        <p className="text-xs text-slate-500 font-medium flex items-center gap-2 mt-0.5">
                            <span>v{version} • {formatRelativeTime(updatedAt)}</span>
                            {isDirty && (
                                <span className="inline-flex items-center gap-1 text-amber-600">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                    Unsaved changes
                                </span>
                            )}
                            {justSaved && !isDirty && (
                                <span className="inline-flex items-center gap-1 text-emerald-600">
                                    <Check className="w-3 h-3" /> Saved
                                </span>
                            )}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {/* Mode switcher */}
                    <div className="hidden sm:flex items-center p-1 bg-slate-100 rounded-xl">
                        <ModeButton active={mode === 'preview'} onClick={() => setMode('preview')} icon={<Eye className="w-3.5 h-3.5" />} label="Preview" />
                        <ModeButton active={mode === 'split'} onClick={() => setMode('split')} icon={<Columns2 className="w-3.5 h-3.5" />} label="Split" />
                        <ModeButton active={mode === 'edit'} onClick={() => setMode('edit')} icon={<Pencil className="w-3.5 h-3.5" />} label="Edit" />
                    </div>

                    {isDirty && (
                        <button
                            onClick={handleRevert}
                            className="btn-secondary text-xs flex items-center gap-1.5"
                            disabled={saving}
                            title="Discard unsaved changes"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Revert
                        </button>
                    )}

                    <button
                        onClick={handleSave}
                        disabled={!isDirty || saving}
                        className={cn(
                            'btn-primary text-xs flex items-center gap-1.5',
                            (!isDirty || saving) && 'opacity-60 cursor-not-allowed'
                        )}
                        title="Save (Ctrl/Cmd+S)"
                    >
                        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        {saving ? 'Saving...' : 'Save'}
                    </button>

                    <button
                        onClick={handleExport}
                        disabled={exporting}
                        className="btn-secondary text-xs flex items-center gap-1.5"
                    >
                        {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        Export
                    </button>

                    <button
                        onClick={onClose}
                        className="btn-secondary p-2"
                        title="Close"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {error && (
                <div className="px-6 py-2 bg-red-50 border-b border-red-100 text-xs text-red-600 font-medium">
                    {error}
                </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-hidden bg-white/40">
                <div className="h-full flex">
                    {showEditor && (
                        <div
                            className={cn(
                                'h-full flex flex-col',
                                mode === 'split' ? 'w-1/2 border-r border-slate-200' : 'w-full'
                            )}
                        >
                            <textarea
                                ref={textareaRef}
                                value={content}
                                onChange={(e) => setContent(e.target.value)}
                                spellCheck={true}
                                placeholder="Write your research paper in Markdown..."
                                className="flex-1 w-full p-6 md:p-10 bg-white font-mono text-sm leading-relaxed text-slate-800 focus:outline-none resize-none"
                            />
                            <div className="px-4 py-1.5 border-t border-slate-100 bg-slate-50/60 text-[11px] text-slate-500 flex items-center justify-between font-medium">
                                <span>{wordCount.toLocaleString()} words • {content.length.toLocaleString()} chars</span>
                                <span className="text-slate-400">Ctrl/Cmd + S to save</span>
                            </div>
                        </div>
                    )}

                    {showPreview && (
                        <div
                            className={cn(
                                'h-full overflow-y-auto p-6 md:p-10',
                                mode === 'split' ? 'w-1/2' : 'w-full'
                            )}
                        >
                            <div className="markdown-content prose prose-slate max-w-4xl mx-auto bg-white p-8 md:p-12 rounded-2xl shadow-sm border border-slate-100">
                                <ReactMarkdown>{content || '*Nothing to preview yet — start writing in the editor.*'}</ReactMarkdown>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function ModeButton({
    active,
    onClick,
    icon,
    label,
}: {
    active: boolean;
    onClick: () => void;
    icon: React.ReactNode;
    label: string;
}) {
    return (
        <button
            onClick={onClick}
            className={cn(
                'px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all',
                active
                    ? 'bg-white text-indigo-600 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
            )}
        >
            {icon}
            {label}
        </button>
    );
}
