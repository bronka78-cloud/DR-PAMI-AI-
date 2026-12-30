import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  Clapperboard,
  Copy,
  Download,
  Film,
  Lock,
  Play,
  Trash2,
  Upload,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatTimecode, getPlanById, OWNER_EMAIL } from '../lib/plans';
import type { ProjectScene, UserProfile, VideoProject } from '../types';

const CINEMA_STYLES = [
  'Drama Cinematográfico 35mm',
  'Documentário Natural',
  'Comercial Automotivo ARRI',
  'Jornalismo & Cidade',
  'Culinária Macro Leica',
  'Suspense Noturno Anamórfico',
];

const DURATION_OPTIONS = [
  { sec: 30, label: '30 seg' },
  { sec: 60, label: '1 min' },
  { sec: 120, label: '2 min' },
  { sec: 180, label: '3 min (recomendado)' },
  { sec: 300, label: '5 min' },
];

interface StudioWorkspaceProps {
  user: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  initialPrompt?: string;
  initialStyle?: string;
  onOpenPricing: () => void;
  onRequireLogin: () => Promise<User | null>;
  onProfileUpdate: (partial: Partial<UserProfile>) => void;
}

export function StudioWorkspace({
  user,
  authReady,
  profile,
  initialPrompt = '',
  initialStyle = CINEMA_STYLES[0],
  onOpenPricing,
  onRequireLogin,
  onProfileUpdate,
}: StudioWorkspaceProps) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [targetDurationSec, setTargetDurationSec] = useState(180);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [resolution, setResolution] = useState<'720p' | '1080p' | '4k'>('1080p');
  const [visualStyle, setVisualStyle] = useState(initialStyle);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [renderNotice, setRenderNotice] = useState('');
  const [rendering, setRendering] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [projects, setProjects] = useState<VideoProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [activeProject, setActiveProject] = useState<VideoProject | null>(null);
  const [scenes, setScenes] = useState<ProjectScene[]>([]);
  const [selectedSceneIndex, setSelectedSceneIndex] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const blobUrlsRef = useRef<string[]>([]);

  const isOwner = Boolean(user?.email === OWNER_EMAIL && user?.emailVerified);
  const activePlan = profile?.planStatus === 'active' ? getPlanById(profile.planId) : undefined;
  const canCreate = isOwner || Boolean(activePlan);
  const maxAllowedDuration = isOwner ? 600 : activePlan?.maxDurationSec ?? 0;

  useEffect(() => {
    if (initialPrompt) setPrompt(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    if (initialStyle) setVisualStyle(initialStyle);
  }, [initialStyle]);

  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setProjects([]);
      return;
    }

    let cancelled = false;
    async function fetchProjects() {
      setLoadingProjects(true);
      const path = 'projects';
      try {
        const q = query(
          collection(db, path),
          where('ownerId', '==', user!.uid),
          limit(25),
        );
        const snap = await getDocs(q);
        if (!cancelled) {
          const items = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as VideoProject)
            .sort((a, b) => {
              const aSec = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
              const bSec = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
              return bSec - aSec;
            });
          setProjects(items);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, path);
      } finally {
        if (!cancelled) setLoadingProjects(false);
      }
    }

    void fetchProjects();
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  async function openProject(project: VideoProject) {
    setActiveProject(project);
    setRenderNotice('');
    setError('');
    setSelectedSceneIndex(0);
    const path = `projects/${project.id}/scenes`;
    try {
      const q = query(collection(db, path), orderBy('orderIndex', 'asc'), limit(60));
      const snap = await getDocs(q);
      const loaded = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ProjectScene);
      setScenes(loaded);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }

  async function handleGenerateStoryboard() {
    setError('');
    setRenderNotice('');

    const activeUser = user ?? (await onRequireLogin());
    if (!activeUser) return;

    const effectiveIsOwner = Boolean(
      activeUser.email === OWNER_EMAIL && activeUser.emailVerified,
    );
    const effectiveCanCreate = effectiveIsOwner || Boolean(activePlan);

    if (!effectiveCanCreate) {
      onOpenPricing();
      return;
    }

    if (prompt.trim().length < 10) {
      setError('Descreva o vídeo realista que você deseja criar (mínimo 10 caracteres).');
      return;
    }

    if (!effectiveIsOwner && targetDurationSec > maxAllowedDuration) {
      setError(
        `Seu plano atual permite vídeos de até ${Math.round(maxAllowedDuration / 60)} min. Faça upgrade para liberar 3 a 10 minutos.`,
      );
      onOpenPricing();
      return;
    }

    setGenerating(true);
    try {
      const response = await fetch('/api/director/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          targetDurationSec,
          aspectRatio,
          resolution,
          visualStyle,
        }),
      });

      const data = (await response.json()) as {
        error?: string;
        title?: string;
        directorSummary?: string;
        targetDurationSec?: number;
        aspectRatio?: '16:9' | '9:16';
        resolution?: '720p' | '1080p' | '4k';
        visualStyle?: string;
        scenes?: ProjectScene[];
      };

      if (!response.ok || !data.scenes) {
        setError(data.error || 'Não foi possível gerar o roteiro realista.');
        setGenerating(false);
        return;
      }

      const activeUid = activeUser.uid;

      const projectPayload = {
        ownerId: activeUid,
        title: (data.title || 'Produção DR PAMI AI').slice(0, 140),
        prompt: prompt.trim().slice(0, 2000),
        targetDurationSec: data.targetDurationSec ?? targetDurationSec,
        aspectRatio: data.aspectRatio ?? aspectRatio,
        resolution: data.resolution ?? resolution,
        visualStyle: (data.visualStyle ?? visualStyle).slice(0, 100),
        directorSummary: (data.directorSummary || 'Roteiro realista cena por cena.').slice(0, 1500),
        sceneCount: data.scenes.length,
        status: 'scripted' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      let createdProjectId = '';
      try {
        const docRef = await addDoc(collection(db, 'projects'), projectPayload);
        createdProjectId = docRef.id;
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, 'projects');
      }

      const savedScenes: ProjectScene[] = [];
      const scenesPath = `projects/${createdProjectId}/scenes`;
      const batch = writeBatch(db);
      for (const scene of data.scenes) {
        const sRef = doc(collection(db, scenesPath));
        const payload = {
          ownerId: activeUid,
          orderIndex: scene.orderIndex,
          title: String(scene.title || `Cena ${scene.orderIndex + 1}`).slice(0, 140),
          durationSec: Math.min(15, Math.max(3, scene.durationSec)),
          timecodeStart: String(scene.timecodeStart || '00:00').slice(0, 16),
          timecodeEnd: String(scene.timecodeEnd || '00:10').slice(0, 16),
          camera: String(scene.camera || '').slice(0, 400),
          lighting: String(scene.lighting || '').slice(0, 400),
          visualPrompt: String(scene.visualPrompt || '').slice(0, 1800),
          audioDesign: String(scene.audioDesign || '').slice(0, 600),
          continuityAnchor: String(scene.continuityAnchor || '').slice(0, 500),
          createdAt: serverTimestamp(),
        };
        batch.set(sRef, payload);
        savedScenes.push({ ...payload, id: sRef.id });
      }
      try {
        await batch.commit();
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, scenesPath);
      }

      if (!effectiveIsOwner && profile && profile.scriptsRemaining > 0) {
        const nextRemaining = Math.max(0, profile.scriptsRemaining - 1);
        try {
          await updateDoc(doc(db, 'users', activeUid), {
            scriptsRemaining: nextRemaining,
            updatedAt: serverTimestamp(),
          });
          onProfileUpdate({ scriptsRemaining: nextRemaining });
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.UPDATE, `users/${activeUid}`);
        }
      }

      const newProject: VideoProject = {
        id: createdProjectId,
        ...projectPayload,
      };
      setProjects((prev) => [newProject, ...prev]);
      setActiveProject(newProject);
      setScenes(savedScenes);
      setSelectedSceneIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar direção cinematográfica.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleAttemptMp4Render() {
    setRendering(true);
    setRenderNotice('');
    try {
      const response = await fetch('/api/video/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: activeProject?.id }),
      });
      const data = (await response.json()) as { error?: string };
      setRenderNotice(
        data.error ||
          'A renderização direta em MP4 requer chave com faturamento ativo (gemini-omni-1.2-flash).',
      );
    } catch {
      setRenderNotice('Não foi possível consultar o servidor de renderização.');
    } finally {
      setRendering(false);
    }
  }

  async function handleDeleteProject(projectId: string) {
    const path = `projects/${projectId}`;
    try {
      await deleteDoc(doc(db, 'projects', projectId));
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (activeProject?.id === projectId) {
        setActiveProject(null);
        setScenes([]);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  function handleAttachLocalClip(file: File | undefined) {
    if (!file || !file.type.startsWith('video/')) return;
    const url = URL.createObjectURL(file);
    blobUrlsRef.current.push(url);
    setScenes((prev) =>
      prev.map((scene, idx) =>
        idx === selectedSceneIndex ? { ...scene, localVideoUrl: url } : scene,
      ),
    );
  }

  function handleCopyPrompt(text: string, id: string) {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  function handleExportScript() {
    if (!activeProject || scenes.length === 0) return;
    const lines = [
      `DR PAMI AI — Plano de Produção Realista`,
      `Título: ${activeProject.title}`,
      `Duração: ${formatTimecode(activeProject.targetDurationSec)} · ${activeProject.resolution.toUpperCase()} · ${activeProject.aspectRatio}`,
      `Estética: ${activeProject.visualStyle}`,
      `Resumo: ${activeProject.directorSummary}`,
      '',
      ...scenes.map(
        (s) =>
          `=== CENA ${s.orderIndex + 1}: ${s.title} (${s.timecodeStart}–${s.timecodeEnd}) ===\n` +
          `Câmera: ${s.camera}\n` +
          `Iluminação: ${s.lighting}\n` +
          `Áudio/Diálogo: ${s.audioDesign}\n` +
          `Continuidade: ${s.continuityAnchor}\n` +
          `Prompt Realista:\n${s.visualPrompt}\n`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-roteiro.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const currentScene = scenes[selectedSceneIndex];
  const totalTimelineSec = scenes.reduce((acc, s) => acc + s.durationSec, 0);

  return (
    <section id="estudio" className="py-12 md:py-16">
      <div className="max-w-7xl mx-auto px-6 md:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-white/10">
          <div>
            <p className="text-sm font-medium text-amber-400">Estúdio DR PAMI AI</p>
            <h1 className="mt-1 text-3xl md:text-4xl font-semibold tracking-tight text-white">
              Direção e criação de vídeos realistas até 3+ minutos
            </h1>
          </div>
          <div className="text-sm text-neutral-300 font-mono tabular-nums">
            {isOwner ? (
              <span>Acesso do proprietário · até 10 min</span>
            ) : activePlan ? (
              <span>
                Plano {activePlan.name} · {profile?.scriptsRemaining ?? 0} roteiros restantes
              </span>
            ) : (
              <button
                type="button"
                onClick={onOpenPricing}
                className="inline-flex items-center gap-2 text-amber-400 hover:text-amber-300 font-sans font-semibold transition-colors"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Assinar plano para criar</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Composer column */}
          <div className="lg:col-span-5 space-y-6">
            <div className="border border-white/10 bg-[#13161B] rounded-lg p-6 space-y-5">
              <div>
                <label htmlFor="studio-prompt" className="block text-sm font-medium text-white mb-2">
                  Descreva o vídeo realista
                </label>
                <textarea
                  id="studio-prompt"
                  rows={5}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ex: Documentário realista de 3 minutos sobre um pescador saindo ao amanhecer no porto, textura real da água, luz dourada de inverno, close nas mãos preparando a rede e som natural do mar..."
                  className="w-full p-3.5 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white placeholder:text-neutral-500 focus:border-amber-500 resize-y leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="studio-duration" className="block text-xs font-medium text-neutral-300 mb-1.5">
                    Duração alvo
                  </label>
                  <select
                    id="studio-duration"
                    value={targetDurationSec}
                    onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                    className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white font-mono tabular-nums focus:border-amber-500"
                  >
                    {DURATION_OPTIONS.map((opt) => (
                      <option key={opt.sec} value={opt.sec} className="bg-[#13161B]">
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="studio-resolution" className="block text-xs font-medium text-neutral-300 mb-1.5">
                    Resolução
                  </label>
                  <select
                    id="studio-resolution"
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value as '720p' | '1080p' | '4k')}
                    className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white font-mono focus:border-amber-500"
                  >
                    <option value="720p" className="bg-[#13161B]">720p HD</option>
                    <option value="1080p" className="bg-[#13161B]">1080p Full HD</option>
                    <option value="4k" className="bg-[#13161B]">4K Ultra HD</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="studio-style" className="block text-xs font-medium text-neutral-300 mb-1.5">
                    Direção fotográfica
                  </label>
                  <select
                    id="studio-style"
                    value={visualStyle}
                    onChange={(e) => setVisualStyle(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-[#0B0D10] border border-white/15 rounded-md text-white focus:border-amber-500"
                  >
                    {CINEMA_STYLES.map((style) => (
                      <option key={style} value={style} className="bg-[#13161B]">
                        {style}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="block text-xs font-medium text-neutral-300 mb-1.5">Proporção</span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0D10] border border-white/15 rounded-md h-10">
                    <button
                      type="button"
                      onClick={() => setAspectRatio('16:9')}
                      className={`text-xs font-mono font-medium rounded transition-colors ${
                        aspectRatio === '16:9' ? 'bg-amber-500 text-[#0B0D10]' : 'text-neutral-300 hover:text-white'
                      }`}
                    >
                      16:9
                    </button>
                    <button
                      type="button"
                      onClick={() => setAspectRatio('9:16')}
                      className={`text-xs font-mono font-medium rounded transition-colors ${
                        aspectRatio === '9:16' ? 'bg-amber-500 text-[#0B0D10]' : 'text-neutral-300 hover:text-white'
                      }`}
                    >
                      9:16
                    </button>
                  </div>
                </div>
              </div>

              {error && (
                <p role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-md p-3">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleGenerateStoryboard()}
                disabled={generating}
                className="w-full py-3 px-5 text-sm font-semibold bg-amber-500 text-[#0B0D10] rounded-md hover:bg-amber-400 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
              >
                <Clapperboard className="w-4 h-4" aria-hidden="true" />
                <span>
                  {generating
                    ? 'Dirigindo cenas realistas...'
                    : canCreate
                      ? `Gerar produção de ${targetDurationSec >= 60 ? `${Math.round(targetDurationSec / 60)} min` : `${targetDurationSec}s`}`
                      : 'Desbloquear estúdio com assinatura'}
                </span>
              </button>

              <p className="text-xs text-neutral-400 leading-relaxed">
                O botão acima gera roteiros cinematográficos realistas de 10s a 15s por cena usando
                o nível gratuito da API. A exportação automática para arquivo MP4 exige faturamento
                Google Cloud.
              </p>
            </div>

            {/* Saved projects */}
            <div className="border border-white/10 bg-[#13161B] rounded-lg p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-semibold text-white">Seus projetos salvos</h2>
                <span className="text-xs text-neutral-400 font-mono tabular-nums">
                  {projects.length}
                </span>
              </div>

              {!user ? (
                <p className="text-sm text-neutral-400">
                  Entre com sua conta Google para acessar seu histórico de roteiros e projetos.
                </p>
              ) : loadingProjects ? (
                <div className="space-y-2.5">
                  <div className="h-12 bg-white/5 rounded-md animate-pulse" />
                  <div className="h-12 bg-white/5 rounded-md animate-pulse" />
                </div>
              ) : projects.length === 0 ? (
                <p className="text-sm text-neutral-400">
                  Nenhum projeto ainda. Descreva sua primeira cena acima para começar.
                </p>
              ) : (
                <ul className="divide-y divide-white/5">
                  {projects.map((proj) => (
                    <li key={proj.id} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => void openProject(proj)}
                        className="text-left min-w-0 flex-1 group"
                      >
                        <p
                          className={`text-sm font-medium truncate transition-colors ${
                            activeProject?.id === proj.id
                              ? 'text-amber-400'
                              : 'text-white group-hover:text-amber-300'
                          }`}
                        >
                          {proj.title}
                        </p>
                        <p className="text-xs text-neutral-400 font-mono tabular-nums">
                          {formatTimecode(proj.targetDurationSec)} · {proj.sceneCount} cenas ·{' '}
                          {proj.resolution.toUpperCase()}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProject(proj.id)}
                        aria-label={`Excluir ${proj.title}`}
                        className="p-2 text-neutral-500 hover:text-red-400 transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Timeline & scene inspector */}
          <div className="lg:col-span-7 space-y-6">
            {!activeProject || scenes.length === 0 ? (
              <div className="border border-white/10 bg-[#13161B] rounded-lg p-10 md:p-14 text-center">
                <Film className="w-10 h-10 text-amber-500/80 mx-auto" aria-hidden="true" />
                <h2 className="mt-4 text-xl font-semibold text-white">
                  Pronto para dirigir sua próxima obra realista
                </h2>
                <p className="mt-2 text-sm text-neutral-400 max-w-md mx-auto leading-relaxed">
                  Ao gerar uma produção, você receberá aqui o player da linha do tempo, todas as
                  tomadas de câmera, direção de luz, design de som e exportação de roteiro completo
                  para 3 minutos ou mais.
                </p>
              </div>
            ) : (
              <>
                <div className="border border-white/10 bg-[#13161B] rounded-lg overflow-hidden">
                  <div className="p-6 border-b border-white/10 flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="text-2xl font-semibold text-white tracking-tight">
                        {activeProject.title}
                      </h2>
                      <p className="mt-1 text-xs text-neutral-400 font-mono tabular-nums">
                        {formatTimecode(totalTimelineSec)} · {scenes.length} cenas ·{' '}
                        {activeProject.aspectRatio} · {activeProject.resolution.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleExportScript}
                        className="px-3.5 py-2 text-xs font-semibold text-neutral-200 border border-white/15 rounded-md hover:bg-white/5 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Exportar roteiro</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleAttemptMp4Render()}
                        disabled={rendering}
                        className="px-3.5 py-2 text-xs font-semibold text-[#0B0D10] bg-amber-500 rounded-md hover:bg-amber-400 disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{rendering ? 'Verificando motor...' : 'Renderizar MP4 realista'}</span>
                      </button>
                    </div>
                  </div>

                  {renderNotice && (
                    <div
                      role="status"
                      className="mx-6 mt-5 p-4 bg-amber-500/10 border border-amber-500/30 rounded-md flex items-start gap-3 text-xs text-amber-100 leading-relaxed"
                    >
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-amber-300">
                          Chave gratuita ativa para roteiros · MP4 automático requer faturamento
                        </p>
                        <p className="mt-1">{renderNotice}</p>
                        <p className="mt-1 text-amber-200/80">
                          Enquanto isso, você pode copiar o prompt fotorrealista de cada cena ou
                          anexar seus clipes MP4 locais abaixo para montar e revisar a linha do tempo.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Preview monitor */}
                  <div className="p-6">
                    <div className="aspect-video w-full rounded-md bg-[#0B0D10] border border-white/10 overflow-hidden flex items-center justify-center">
                      {currentScene?.localVideoUrl ? (
                        <video
                          key={currentScene.localVideoUrl}
                          src={currentScene.localVideoUrl}
                          controls
                          className="w-full h-full object-contain bg-black"
                        />
                      ) : (
                        <div className="p-8 text-center max-w-lg">
                          <p className="text-xs font-mono tabular-nums text-amber-400">
                            CENA {selectedSceneIndex + 1} · {currentScene?.timecodeStart}–
                            {currentScene?.timecodeEnd}
                          </p>
                          <h3 className="mt-2 text-xl font-semibold text-white">
                            {currentScene?.title}
                          </h3>
                          <p className="mt-3 text-xs text-neutral-400 leading-relaxed">
                            Nenhum clipe MP4 anexado a esta cena ainda. Anexe um arquivo de vídeo
                            local para pré-visualizar na linha do tempo ou ative a chave com
                            faturamento para renderizar via gemini-omni-1.2-flash.
                          </p>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime"
                            className="hidden"
                            onChange={(e) => handleAttachLocalClip(e.target.files?.[0])}
                          />
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="mt-5 px-4 py-2 text-xs font-semibold text-white border border-white/20 rounded-md hover:bg-white/10 transition-colors inline-flex items-center gap-2"
                          >
                            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Anexar clipe MP4 real</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Timeline selector */}
                    <div className="mt-5">
                      <p className="text-xs font-medium text-neutral-400 mb-2">
                        Linha do tempo ({scenes.length} tomadas contínuas)
                      </p>
                      <div className="flex gap-2 overflow-x-auto pb-2">
                        {scenes.map((scene, idx) => (
                          <button
                            key={scene.id || idx}
                            type="button"
                            onClick={() => setSelectedSceneIndex(idx)}
                            className={`min-w-[116px] text-left p-2.5 rounded-md border transition-colors shrink-0 ${
                              idx === selectedSceneIndex
                                ? 'border-amber-500 bg-amber-500/15 text-white'
                                : 'border-white/10 bg-[#0B0D10] text-neutral-300 hover:border-white/25'
                            }`}
                          >
                            <div className="text-[11px] font-mono tabular-nums text-amber-400">
                              {scene.timecodeStart}–{scene.timecodeEnd}
                            </div>
                            <div className="mt-1 text-xs font-medium truncate">
                              {idx + 1}. {scene.title}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Scene details */}
                {currentScene && (
                  <div className="border border-white/10 bg-[#13161B] rounded-lg p-6 space-y-5">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-mono tabular-nums text-amber-400">
                          Cena {selectedSceneIndex + 1} de {scenes.length} ·{' '}
                          {currentScene.durationSec}s
                        </p>
                        <h3 className="mt-1 text-xl font-semibold text-white">
                          {currentScene.title}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyPrompt(
                            currentScene.visualPrompt,
                            currentScene.id || String(selectedSceneIndex),
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium text-neutral-200 border border-white/15 rounded-md hover:bg-white/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {copiedId === (currentScene.id || String(selectedSceneIndex)) ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copiar prompt</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <p className="text-xs font-medium text-neutral-400">Câmera e lente</p>
                        <p className="mt-1 text-neutral-200">{currentScene.camera}</p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-neutral-400">Iluminação realista</p>
                        <p className="mt-1 text-neutral-200">{currentScene.lighting}</p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-neutral-400">Áudio e diálogo</p>
                        <p className="mt-1 text-neutral-200">{currentScene.audioDesign}</p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-neutral-400">Continuidade</p>
                        <p className="mt-1 text-neutral-200">{currentScene.continuityAnchor}</p>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-white/10">
                      <p className="text-xs font-medium text-neutral-400 mb-2">
                        Prompt cinematográfico pronto para renderização MP4
                      </p>
                      <p className="text-sm text-neutral-100 leading-relaxed bg-[#0B0D10] border border-white/10 rounded-md p-4">
                        {currentScene.visualPrompt}
                      </p>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
