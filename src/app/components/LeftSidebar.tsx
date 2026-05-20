import { useState } from 'react';
import { ScrollArea } from './ui/scroll-area';
import { Button } from './ui/button';
import { Input } from './ui/input';
import {
  Folder,
  FileCode,
  Box,
  Building,
  ChevronRight,
  ChevronDown,
  Search,
  Clock3,
} from 'lucide-react';
import { Project, AssetType } from '../types';
import { cn } from './ui/utils';

interface LeftSidebarProps {
  project: Project;
  selectedAsset: { type: AssetType; id: string } | null;
  dirtyAssetIds: Record<string, boolean>;
  onSelectAsset: (type: AssetType, id: string) => void;
  onCreateAsset: (type: AssetType) => void;
}

export function LeftSidebar({
  project,
  selectedAsset,
  dirtyAssetIds,
  onSelectAsset,
  onCreateAsset,
}: LeftSidebarProps) {
  const [expandedSections, setExpandedSections] = useState<Set<AssetType>>(
    new Set(['script', 'object', 'building'])
  );
  const [searchQuery, setSearchQuery] = useState('');
  const comingSoonTypes = new Set<AssetType>(['object', 'building']);

  const toggleSection = (type: AssetType) => {
    const newExpanded = new Set(expandedSections);
    if (newExpanded.has(type)) {
      newExpanded.delete(type);
    } else {
      newExpanded.add(type);
    }
    setExpandedSections(newExpanded);
  };

  const sections = [
    {
      type: 'script' as AssetType,
      label: 'Scripts',
      icon: FileCode,
      items: project.scripts,
      color: 'text-blue-500',
      isComingSoon: false,
    },
    {
      type: 'object' as AssetType,
      label: 'Objects',
      icon: Box,
      items: project.objects,
      color: 'text-purple-500',
      isComingSoon: true,
    },
    {
      type: 'building' as AssetType,
      label: 'Buildings',
      icon: Building,
      items: project.buildings,
      color: 'text-green-500',
      isComingSoon: true,
    }
  ];

  const filterItems = (items: any[]) => {
    if (!searchQuery) return items;
    return items.filter(item =>
      item.name.toLowerCase().includes(searchQuery.toLowerCase())
    );
  };

  return (
    <div className="h-full flex flex-col bg-slate-900 text-white">
      <div className="p-4 border-b border-slate-700">
        <div className="flex items-center gap-2 mb-3">
          <Folder className="w-5 h-5 text-blue-400" />
          <div>
            <h2 className="font-semibold">{project.name}</h2>
            <p className="text-xs text-slate-400">{project.description}</p>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
          <Input
            type="text"
            placeholder="Search assets..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-slate-800 border-slate-700 text-white placeholder:text-slate-500"
          />
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-2">
          {sections.map((section) => {
            const Icon = section.icon;
            const isExpanded = expandedSections.has(section.type);
            const filteredItems = section.isComingSoon ? [] : filterItems(section.items);

            return (
              <div key={section.type} className="mb-2">
                <div className="w-full flex items-center gap-2 px-3 py-2 rounded-md hover:bg-slate-800 transition-colors">
                  <button
                    onClick={() => toggleSection(section.type)}
                    className="flex items-center gap-2 flex-1"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                    <Icon className={cn('w-4 h-4', section.color)} />
                    <span className="flex-1 text-left">{section.label}</span>
                    {section.isComingSoon ? (
                      <span className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] uppercase tracking-wide text-amber-300">
                        Coming Soon
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">{filteredItems.length}</span>
                    )}
                  </button>
                  {!section.isComingSoon ? (
                    <button
                      className="h-6 w-6 flex items-center justify-center hover:bg-slate-700 rounded-md transition-colors"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCreateAsset(section.type);
                      }}
                    >
                      <span className="text-sm leading-none">+</span>
                    </button>
                  ) : null}
                </div>

                {isExpanded && (
                  <div className="ml-6 mt-1 space-y-1">
                    {section.isComingSoon ? (
                      <div className="rounded-md border border-dashed border-slate-700 bg-slate-950/60 px-3 py-3 text-xs text-slate-400">
                        <div className="flex items-center gap-2 text-amber-300">
                          <Clock3 className="h-3.5 w-3.5" />
                          <span>{section.label} are coming soon</span>
                        </div>
                        <p className="mt-2 leading-relaxed text-slate-500">
                          Script workflows are active right now. Object and building editors will be re-enabled later.
                        </p>
                      </div>
                    ) : filteredItems.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-slate-500">
                        No {section.label.toLowerCase()} yet
                      </div>
                    ) : (
                      filteredItems.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => onSelectAsset(section.type, item.id)}
                          className={cn(
                            'w-full text-left px-3 py-2 rounded-md text-sm hover:bg-slate-800 transition-colors truncate',
                            selectedAsset?.type === section.type &&
                              selectedAsset?.id === item.id &&
                              'bg-slate-800 text-blue-400'
                          )}
                        >
                          <span className="truncate">{item.name}</span>
                          {dirtyAssetIds[item.id] ? (
                            <span className="ml-2 shrink-0 text-[10px] uppercase tracking-wide text-amber-400">
                              unsaved
                            </span>
                          ) : null}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}