import React from 'react';
import { Search, Wrench } from 'lucide-react';
import { MediaCategory } from '../types/media';
import { formatCategoryLabel } from '../utils/formatters';

export type FilterTab = 'Todos' | MediaCategory | 'Minha Lista';

export const CATALOG_TABS: FilterTab[] = [
  'Todos',
  'Filmes',
  'Shorts',
  'Louvores',
  'Pregações',
  'Documentários',
  'Infantil',
  'Minha Lista',
];

interface TopBarProps {
  activeTab: FilterTab;
  onSelectTab: (tab: FilterTab) => void;
  onOpenSearch: () => void;
  onOpenMaintenance: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenSearch,
  onOpenMaintenance,
}) => {
  return (
    <header className="sticky top-0 z-40 h-20 bg-[#08080A]/90 backdrop-blur-md border-b border-white/[0.06]">
      <div className="max-w-[1360px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-4 xl:gap-8">
        {/* Zone 1: Brand Logo Lockup */}
        <button
          type="button"
          onClick={() => onSelectTab('Todos')}
          aria-label="Atos Prime — Início"
          className="inline-flex items-center gap-2.5 sm:gap-3 hover:opacity-90 transition-opacity duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5A93B]"
        >
          <img
            src="/assets/logo-atos-prime-icon.png"
            alt="Ícone Atos Prime"
            className="w-11 h-11 sm:w-13 sm:h-13 xl:w-14 xl:h-14 object-contain shrink-0"
          />
          <img
            src="/assets/logo-atos-prime-wordmark.png"
            alt="Atos Prime"
            className="h-4 sm:h-[18px] xl:h-[22px] w-auto object-contain shrink-0"
          />
        </button>

        {/* Zone 2: Category Tabs directly in the Main Top Bar */}
        <nav
          role="tablist"
          aria-label="Categorias do catálogo"
          className="hidden lg:flex items-center gap-1 p-1 rounded-xl bg-[#111115] border border-white/[0.08]"
        >
          {CATALOG_TABS.map((tab) => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                role="tab"
                aria-selected={isActive}
                type="button"
                onClick={() => onSelectTab(tab)}
                className={`px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B] ${
                  isActive
                    ? 'bg-[#E5A93B] text-[#08080A] font-semibold'
                    : 'text-[#A19E97] hover:text-[#F5F3EF]'
                }`}
              >
                {formatCategoryLabel(tab)}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onOpenMaintenance}
            className="inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-medium text-[#A19E97] hover:text-[#F5F3EF] hover:bg-white/[0.04] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
          >
            <Wrench className="w-3.5 h-3.5 text-[#E5A93B]" aria-hidden="true" />
            <span>Manutenção</span>
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#18181D] hover:bg-[#23232A] border border-white/10 text-sm font-medium text-[#F5F3EF] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B]"
          >
            <Search className="w-4 h-4 text-[#E5A93B]" aria-hidden="true" />
            <span>Buscar</span>
          </button>
        </div>
      </div>
    </header>
  );
};
