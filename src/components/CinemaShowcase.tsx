import { useState } from 'react';
import { ArrowUpRight, Film } from 'lucide-react';

export interface ShowcaseItem {
  id: string;
  title: string;
  durationLabel: string;
  cameraSpec: string;
  style: string;
  imageUrl: string;
  alt: string;
  prompt: string;
  featured?: boolean;
}

export const SHOWCASE_ITEMS: ShowcaseItem[] = [
  {
    id: 'lisbon-dusk',
    title: 'Horizonte Atlântico ao Entardecer',
    durationLabel: '3:00 min · 12 cenas',
    cameraSpec: 'Leica 35mm · 4K 16:9',
    style: 'Documentário Natural',
    imageUrl: '/src/assets/images/showcase_lisbon_dusk_1798658901103.jpg',
    alt: 'Tomada aérea fotorrealista sobre telhados históricos europeus e mar ao pôr do sol',
    featured: true,
    prompt:
      'Documentário cinematográfico realista de 3 minutos acompanhando uma cidade costeira histórica do amanhecer ao entardecer. Câmera aérea lenta sobre telhados de terracota, barcos saindo da baía, pessoas reais abrindo cafés em ruas de pedra, luz dourada natural, som de gaivotas, ondas e sinos distantes.',
  },
  {
    id: 'savanna-doc',
    title: 'Travessia da Savana Dourada',
    durationLabel: '3:30 min · 14 cenas',
    cameraSpec: 'Teleobjetiva 200mm · 1080p',
    style: 'Documentário Natural',
    imageUrl: '/src/assets/images/showcase_savanna_doc_1798658903552.jpg',
    alt: 'Manada de elefantes caminhando pela savana dourada ao amanhecer',
    prompt:
      'Documentário de vida selvagem estilo cinema natural de 3 minutos e meio sobre uma manada de elefantes atravessando a savana ao nascer do sol. Poeira iluminada por raios baixos, textura real de pele, respiração visível no ar frio da manhã, captação suave em lente 200mm com som ambiente autêntico.',
  },
  {
    id: 'alpine-drive',
    title: 'Estrada Alpina na Hora Azul',
    durationLabel: '2:00 min · 8 cenas',
    cameraSpec: 'ARRI Alexa Mini · 4K',
    style: 'Comercial Automotivo ARRI',
    imageUrl: '/src/assets/images/showcase_alpine_drive_1798658901508.jpg',
    alt: 'Cupê escuro percorrendo estrada molhada nas montanhas alpinas ao crepúsculo',
    prompt:
      'Filme comercial automotivo fotorrealista de 2 minutos mostrando um cupê escuro percorrendo curvas úmidas de uma estrada alpina na hora azul. Faróis quentes atravessando neblina baixa, reflexos reais no asfalto molhado, tomadas externas de rastreamento e detalhes internos silenciosos do motorista.',
  },
  {
    id: 'culinary-studio',
    title: 'Ritual do Expresso Artesanal',
    durationLabel: '1:30 min · 9 cenas',
    cameraSpec: 'Leica Macro 50mm · 4K',
    style: 'Culinária Macro Leica',
    imageUrl: '/src/assets/images/showcase_culinary_studio_1798658901313.jpg',
    alt: 'Extração macro de café expresso com vapor natural sob luz da manhã',
    prompt:
      'Curta documental gastronômico realista de 90 segundos sobre a preparação de café expresso artesanal em uma manhã silenciosa. Vapor natural contra luz de janela, gotas de crema escura em copo facetado sobre madeira escura, mãos reais operando a alavanca e som nítido da extração.',
  },
];

interface CinemaShowcaseProps {
  onUsePrompt: (item: ShowcaseItem) => void;
}

function CinemaImage({ src, alt, title }: { src: string; alt: string; title: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#1C2027] via-[#13161B] to-[#0B0D10] flex flex-col items-center justify-center p-6 text-center">
        <Film className="w-8 h-8 text-amber-500/70 mb-2" aria-hidden="true" />
        <span className="text-sm font-medium text-neutral-300">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
    />
  );
}

export function CinemaShowcase({ onUsePrompt }: CinemaShowcaseProps) {
  const [featured, ...secondary] = SHOWCASE_ITEMS;

  return (
    <section id="galeria" className="py-20 md:py-28 border-t border-white/10">
      <div className="max-w-7xl mx-auto px-6 md:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <p className="text-sm font-medium text-amber-400">Estética cinematográfica real</p>
            <h2 className="mt-2 text-3xl md:text-4xl font-semibold tracking-tight text-white">
              Direção pensada para lentes físicas, não simulações
            </h2>
          </div>
          <p className="max-w-md text-sm md:text-base text-neutral-400 leading-relaxed">
            Cada referência abaixo define luz natural, profundidade de campo e continuidade entre
            tomadas para projetos de 1 a 5+ minutos.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <article className="lg:col-span-7 group border border-white/10 bg-[#13161B] rounded-lg overflow-hidden flex flex-col">
            <div className="relative aspect-[16/10] w-full overflow-hidden">
              <CinemaImage
                src={featured.imageUrl}
                alt={featured.alt}
                title={featured.title}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 md:p-8">
                <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-200 font-mono tabular-nums">
                  <span>{featured.durationLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{featured.cameraSpec}</span>
                </div>
                <h3 className="mt-2 text-2xl md:text-3xl font-semibold tracking-tight text-white">
                  {featured.title}
                </h3>
                <button
                  type="button"
                  onClick={() => onUsePrompt(featured)}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Usar roteiro no estúdio</span>
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="p-6 md:p-8 flex-1 flex items-center">
              <p className="text-sm text-neutral-300 leading-relaxed">{featured.prompt}</p>
            </div>
          </article>

          <div className="lg:col-span-5 flex flex-col gap-6">
            {secondary.map((item) => (
              <article
                key={item.id}
                className="group border border-white/10 bg-[#13161B] rounded-lg overflow-hidden grid grid-cols-1 sm:grid-cols-12 flex-1"
              >
                <div className="sm:col-span-5 relative aspect-[16/10] sm:aspect-auto overflow-hidden">
                  <CinemaImage src={item.imageUrl} alt={item.alt} title={item.title} />
                </div>
                <div className="sm:col-span-7 p-5 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-neutral-400 font-mono tabular-nums">
                      {item.durationLabel} · {item.cameraSpec}
                    </div>
                    <h3 className="mt-1.5 text-lg font-semibold text-white tracking-tight">
                      {item.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUsePrompt(item)}
                    className="mt-4 self-start inline-flex items-center gap-1 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Carregar no estúdio</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
