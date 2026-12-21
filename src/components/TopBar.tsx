import React from 'react';
import { Search } from 'lucide-react';
import { MediaCategory } from '../types/media';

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
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onOpenSearch,
}) => {
  return (
    <header className="sticky top-0 z-40 h-20 bg-[#08080A]/90 backdrop-blur-md border-b border-white/[0.06]">
      <div className="max-w-[1360px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Logo + Single-line Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('Todos')}
          className="inline-flex items-center gap-3 font-editorial text-xl sm:text-2xl font-bold tracking-tight text-[#F5F3EF] hover:text-[#E5A93B] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5A93B]"
        >
          <img
            src="/assets/logo-atos-prime.png"
            alt="Logo Atos Prime"
            className="w-12 h-12 sm:w-14 sm:h-14 object-contain shrink-0"
          />
          <span>Atos Prime</span>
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
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93B] ${
                  isActive
                    ? 'bg-[#E5A93B] text-[#08080A] font-semibold'
                    : 'text-[#A19E97] hover:text-[#F5F3EF]'
                }`}
              >
                {tab}
              </button>
            );
          })}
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
