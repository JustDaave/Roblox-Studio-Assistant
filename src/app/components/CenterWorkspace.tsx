import { AssetType, Building, GameObject, Project } from '../types';
import { ScriptEditor } from './ScriptEditor';
import { ObjectPreview } from './ObjectPreview';
import { BuildingView } from './BuildingView';
import { FileCode, Box, Building as BuildingIcon, FolderOpen } from 'lucide-react';

interface CenterWorkspaceProps {
  selectedAsset: { type: AssetType; id: string } | null;
  project: Project;
  dirtyAssetIds: Record<string, boolean>;
  savingAssetIds: Record<string, boolean>;
  onUpdateScript: (id: string, updates: Partial<Pick<Project['scripts'][number], 'name' | 'content'>>) => void;
  onUpdateObject: (id: string, updates: Partial<Pick<GameObject, 'type' | 'properties' | 'parts'>>) => void;
  onUpdateBuilding: (id: string, updates: Partial<Pick<Building, 'type' | 'layout' | 'structure'>>) => void;
  onSaveAsset: (assetRef: { type: AssetType; id: string }) => void;
  onDeleteAsset: (assetRef: { type: AssetType; id: string }) => void;
}

export function CenterWorkspace({
  selectedAsset,
  project,
  dirtyAssetIds,
  savingAssetIds,
  onUpdateScript,
  onUpdateObject,
  onUpdateBuilding,
  onSaveAsset,
  onDeleteAsset,
}: CenterWorkspaceProps) {
  if (!selectedAsset) {
    return (
      <div className="h-full flex items-center justify-center bg-slate-900 text-white">
        <div className="text-center space-y-4">
          <FolderOpen className="w-16 h-16 mx-auto text-slate-700" />
          <div>
            <h3 className="text-xl font-medium mb-2">Welcome to DevForge</h3>
            <p className="text-slate-400 max-w-md">
              Select a script from the sidebar to start editing,
              or use the AI panel to generate a new script.
            </p>
          </div>
          <div className="flex gap-6 justify-center text-sm text-slate-500">
            <div className="flex items-center gap-2">
              <FileCode className="w-5 h-5 text-blue-500" />
              <span>Scripts</span>
            </div>
            <div className="flex items-center gap-2">
              <Box className="w-5 h-5 text-purple-500" />
              <span>Objects coming soon</span>
            </div>
            <div className="flex items-center gap-2">
              <BuildingIcon className="w-5 h-5 text-green-500" />
              <span>Buildings coming soon</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Find the selected asset
  let content = null;

  if (selectedAsset.type === 'script') {
    const script = project.scripts.find((entry) => entry.id === selectedAsset.id);
    if (script) {
      content = (
        <ScriptEditor
          script={script}
          isDirty={Boolean(dirtyAssetIds[script.id])}
          isSaving={Boolean(savingAssetIds[script.id])}
          onUpdateContent={(content) => onUpdateScript(script.id, { content })}
          onUpdateName={(name) => onUpdateScript(script.id, { name })}
          onSave={() => onSaveAsset({ type: 'script', id: script.id })}
          onDelete={() => onDeleteAsset({ type: 'script', id: script.id })}
        />
      );
    }
  } else if (selectedAsset.type === 'object') {
    const object = project.objects.find((entry) => entry.id === selectedAsset.id);
    if (object) {
      content = (
        <ObjectPreview
          object={object}
          isDirty={Boolean(dirtyAssetIds[object.id])}
          isSaving={Boolean(savingAssetIds[object.id])}
          onUpdate={(updates) => onUpdateObject(object.id, updates)}
          onSave={() => onSaveAsset({ type: 'object', id: object.id })}
          onDelete={() => onDeleteAsset({ type: 'object', id: object.id })}
        />
      );
    }
  } else if (selectedAsset.type === 'building') {
    const building = project.buildings.find((entry) => entry.id === selectedAsset.id);
    if (building) {
      content = (
        <BuildingView
          building={building}
          objects={project.objects}
          isDirty={Boolean(dirtyAssetIds[building.id])}
          isSaving={Boolean(savingAssetIds[building.id])}
          onUpdate={(updates) => onUpdateBuilding(building.id, updates)}
          onSave={() => onSaveAsset({ type: 'building', id: building.id })}
          onDelete={() => onDeleteAsset({ type: 'building', id: building.id })}
        />
      );
    }
  }

  return content || (
    <div className="h-full flex items-center justify-center bg-slate-900 text-white">
      <div className="text-center text-slate-400">
        <p>Asset not found</p>
      </div>
    </div>
  );
}
