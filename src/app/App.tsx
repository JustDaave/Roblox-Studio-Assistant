import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from './components/ui/resizable';
import { Button } from './components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './components/ui/select';
import { LeftSidebar } from './components/LeftSidebar';
import { CenterWorkspace } from './components/CenterWorkspace';
import { AIPanel } from './components/AIPanel';
import { PluginDevTools } from './components/PluginDevTools';
import { AppSettings, Project, AssetType, Script, GameObject, Building } from './types';
import { Hammer, Plug, FolderPlus } from 'lucide-react';
import { Toaster } from './components/ui/sonner';
import { toast } from 'sonner';
import {
  createAsset,
  createProject,
  deleteAsset,
  generateAsset,
  getProjects,
  getSettings,
  updateAsset,
} from './api';
import { CreateProjectDialog } from './components/CreateProjectDialog';

function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [currentProjectId, setCurrentProjectId] = useState<string | undefined>(undefined);
  const [selectedAsset, setSelectedAsset] = useState<{ type: AssetType; id: string } | null>(null);
  const [showPluginTools, setShowPluginTools] = useState(false);
  const [dirtyAssetIds, setDirtyAssetIds] = useState<Record<string, boolean>>({});
  const [savingAssetIds, setSavingAssetIds] = useState<Record<string, boolean>>({});

  const currentProject = projects.find((project) => project.id === currentProjectId);
  const selectedScript =
    currentProject && selectedAsset?.type === 'script'
      ? currentProject.scripts.find((script) => script.id === selectedAsset.id) || null
      : null;

  useEffect(() => {
    void bootstrapApplication();
  }, []);

  useEffect(() => {
    if (projects.length === 0) {
      setCurrentProjectId(undefined);
      setSelectedAsset(null);
      return;
    }

    if (!currentProjectId || !projects.some((project) => project.id === currentProjectId)) {
      setCurrentProjectId(projects[0].id);
    }
  }, [currentProjectId, projects]);

  useEffect(() => {
    if (!currentProject || !selectedAsset) {
      return;
    }

    if (!getAssetFromProject(currentProject, selectedAsset)) {
      setSelectedAsset(null);
    }
  }, [currentProject, selectedAsset]);

  useEffect(() => {
    if (selectedAsset && selectedAsset.type !== 'script') {
      setSelectedAsset(null);
    }
  }, [selectedAsset]);

  const handleSelectAsset = (type: AssetType, id: string) => {
    setSelectedAsset({ type, id });
  };

  const handleCreateAsset = async (type: AssetType) => {
    if (!currentProject) {
      toast.error('Create a project before adding assets');
      return;
    }

    if (type !== 'script') {
      toast.info(`${capitalize(type)} support is coming soon`);
      return;
    }

    try {
      const asset = await createAsset(buildCreateAssetPayload(currentProject.id, type));
      setProjects((previousProjects) =>
        previousProjects.map((project) =>
          project.id === currentProject.id ? insertAssetIntoProject(project, type, asset) : project
        )
      );
      setSelectedAsset({ type, id: asset.id });
      toast.success(`${capitalize(type)} created`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create asset');
    }
  };

  const handleGenerate = async (input: {
    assetType: AssetType;
    prompt: string;
    mode: 'create' | 'edit-script';
    targetScriptId?: string;
    contextScriptIds: string[];
  }) => {
    if (!currentProject) {
      throw new Error('Create a project before generating assets');
    }

    if (input.mode === 'create' && input.assetType !== 'script') {
      throw new Error(`${capitalize(input.assetType)} generation is coming soon`);
    }

    const targetScript = input.targetScriptId
      ? currentProject.scripts.find((script) => script.id === input.targetScriptId)
      : undefined;

    if (input.mode === 'edit-script' && !targetScript) {
      throw new Error('Select a script to edit');
    }

    const contextScripts = currentProject.scripts
      .filter(
        (script) =>
          input.contextScriptIds.includes(script.id) && script.id !== targetScript?.id
      )
      .map(serializeScriptContext);

    const response = await generateAsset({
      projectId: currentProject.id,
      assetType: input.assetType,
      prompt: input.prompt,
      mode: input.mode,
      projectContext: {
        name: currentProject.name,
        description: currentProject.description,
      },
      targetScript: targetScript ? serializeScriptContext(targetScript) : undefined,
      contextScripts,
    });

    if (input.mode === 'edit-script') {
      const updatedScript = response.asset as Script;
      setProjects((previousProjects) =>
        previousProjects.map((project) =>
          project.id === currentProject.id ? replaceAssetInProject(project, 'script', updatedScript) : project
        )
      );
      setSelectedAsset({ type: 'script', id: updatedScript.id });
      markAssetDirty(updatedScript.id, setDirtyAssetIds);
      return;
    }

    setProjects((previousProjects) =>
      previousProjects.map((project) =>
        project.id === currentProject.id ? insertAssetIntoProject(project, input.assetType, response.asset) : project
      )
    );
    setSelectedAsset({ type: input.assetType, id: response.asset.id });
  };

  const handleUpdateScript = (id: string, updates: Partial<Pick<Script, 'name' | 'content'>>) => {
    if (!currentProject) {
      return;
    }

    const script = currentProject.scripts.find((entry) => entry.id === id);
    if (script) {
      const nextName = typeof updates.name === 'string' ? updates.name : script.name;
      const nextContent = typeof updates.content === 'string' ? updates.content : script.content;

      if (script.name === nextName && script.content === nextContent) {
        return;
      }

      const updatedScript = { ...script, name: nextName, content: nextContent };
      setProjects((previousProjects) =>
        previousProjects.map((project) =>
          project.id === currentProject.id ? replaceAssetInProject(project, 'script', updatedScript) : project
        )
      );
      markAssetDirty(id, setDirtyAssetIds);
    }
  };

  const handleUpdateObject = (
    id: string,
    updates: Partial<Pick<GameObject, 'type' | 'properties' | 'parts'>>
  ) => {
    if (!currentProject) {
      return;
    }

    const object = currentProject.objects.find((entry) => entry.id === id);
    if (object) {
      const updatedObject: GameObject = {
        ...object,
        ...updates,
        properties: updates.properties || object.properties,
        parts: updates.parts || object.parts,
      };
      setProjects((previousProjects) =>
        previousProjects.map((project) =>
          project.id === currentProject.id ? replaceAssetInProject(project, 'object', updatedObject) : project
        )
      );
      markAssetDirty(id, setDirtyAssetIds);
    }
  };

  const handleUpdateBuilding = (
    id: string,
    updates: Partial<Pick<Building, 'type' | 'layout' | 'structure'>>
  ) => {
    if (!currentProject) {
      return;
    }

    const building = currentProject.buildings.find((entry) => entry.id === id);
    if (building) {
      const updatedBuilding: Building = {
        ...building,
        ...updates,
        layout: updates.layout || building.layout,
        structure: updates.structure || building.structure,
      };
      setProjects((previousProjects) =>
        previousProjects.map((project) =>
          project.id === currentProject.id ? replaceAssetInProject(project, 'building', updatedBuilding) : project
        )
      );
      markAssetDirty(id, setDirtyAssetIds);
    }
  };

  const handleSaveAsset = async (assetRef: { type: AssetType; id: string } | null = selectedAsset) => {
    if (!currentProject || !assetRef) {
      return;
    }

    const asset = getAssetFromProject(currentProject, assetRef);
    if (!asset) {
      toast.error('Asset not found');
      return;
    }

    setSavingAssetIds((previousState) => ({ ...previousState, [assetRef.id]: true }));

    try {
      const payload = buildAssetUpdatePayloadForRef(assetRef.type, asset);
      const savedAsset = await updateAsset(assetRef.id, payload);
      setProjects((previousProjects) =>
        previousProjects.map((project) => replaceSavedAsset(project, savedAsset))
      );
      clearAssetFlag(assetRef.id, setDirtyAssetIds);
      toast.success(`${capitalize(assetRef.type)} saved`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save asset');
    } finally {
      clearAssetFlag(assetRef.id, setSavingAssetIds);
    }
  };

  const handleDeleteAsset = async (assetRef: { type: AssetType; id: string } | null = selectedAsset) => {
    if (!currentProject || !assetRef) {
      return;
    }

    const asset = getAssetFromProject(currentProject, assetRef);
    if (!asset) {
      toast.error('Asset not found');
      return;
    }

    if (!window.confirm(`Delete "${asset.name}"? This cannot be undone.`)) {
      return;
    }

    try {
      await deleteAsset(assetRef.id);
      setProjects((previousProjects) =>
        previousProjects.map((project) =>
          project.id === currentProject.id ? removeAssetFromProject(project, assetRef.type, assetRef.id) : project
        )
      );
      clearAssetFlag(assetRef.id, setDirtyAssetIds);
      clearAssetFlag(assetRef.id, setSavingAssetIds);
      if (selectedAsset?.id === assetRef.id && selectedAsset.type === assetRef.type) {
        setSelectedAsset(null);
      }
      toast.success(`${capitalize(assetRef.type)} deleted`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete asset');
    }
  };

  const handleCreateProject = async (input: { name: string; description: string }) => {
    if (!settings?.mongoConfigured) {
      toast.error('Configure MongoDB before creating a project');
      return;
    }

    try {
      setIsCreatingProject(true);
      const project = await createProject({
        name: input.name.trim() || 'Untitled Project',
        description: input.description.trim() || buildProjectDescription(input.name),
      });
      setProjects((previousProjects) => [project, ...previousProjects]);
      setCurrentProjectId(project.id);
      setSelectedAsset(null);
      setShowCreateProject(false);
      toast.success('Project created');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create project');
    } finally {
      setIsCreatingProject(false);
    }
  };

  async function bootstrapApplication() {
    try {
      setIsLoading(true);
      const nextSettings = await getSettings();
      setSettings(nextSettings);
      await loadProjects(nextSettings.mongoConfigured, nextSettings);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to initialize app');
    } finally {
      setIsLoading(false);
    }
  }

  async function loadProjects(createDefaultWhenEmpty = false, settingsOverride?: AppSettings) {
    const activeSettings = settingsOverride || settings;

    if (!activeSettings?.mongoConfigured) {
      setProjects([]);
      setCurrentProjectId(undefined);
      setSelectedAsset(null);
      return;
    }

    const loadedProjects = await getProjects();
    if (loadedProjects.length === 0 && createDefaultWhenEmpty) {
      const defaultProject = await createProject({
        name: 'Untitled Project',
        description: 'Start with an empty workspace and add your own scripts.',
      });
      setProjects([defaultProject]);
      setCurrentProjectId(defaultProject.id);
      return;
    }

    setProjects(loadedProjects);
    setCurrentProjectId((previousProjectId) => previousProjectId && loadedProjects.some((project) => project.id === previousProjectId)
      ? previousProjectId
      : loadedProjects[0]?.id);
  }

  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-950 text-white">
        <div className="text-center space-y-3">
          <Hammer className="w-10 h-10 mx-auto text-blue-500" />
          <div>
            <h1 className="text-xl font-semibold">Loading DevForge</h1>
            <p className="text-sm text-slate-400">Connecting to local services and loading your workspace.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-slate-950">
      <header className="h-14 border-b border-slate-700 bg-slate-900 flex items-center justify-between px-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Hammer className="w-6 h-6 text-blue-500" />
            <h1 className="text-xl font-bold text-white">DevForge</h1>
          </div>
          <div className="h-6 w-px bg-slate-700" />
          <Select value={currentProjectId} onValueChange={setCurrentProjectId} disabled={projects.length === 0}>
            <SelectTrigger className="w-64 bg-slate-800 border-slate-700 text-white">
              <SelectValue placeholder="Select a project" />
            </SelectTrigger>
            <SelectContent>
              {projects.map(project => (
                <SelectItem key={project.id} value={project.id}>
                  {project.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowCreateProject(true)}
            disabled={!settings?.mongoConfigured}
            className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
          >
            <FolderPlus className="w-4 h-4 mr-2" />
            New Project
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowPluginTools(true)}
            className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
          >
            <Plug className="w-4 h-4 mr-2" />
            Roblox Plugin
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-hidden">
        {currentProject ? (
          <ResizablePanelGroup direction="horizontal">
            <ResizablePanel defaultSize={20} minSize={15} maxSize={30}>
              <LeftSidebar
                project={currentProject}
                selectedAsset={selectedAsset}
                dirtyAssetIds={dirtyAssetIds}
                onSelectAsset={handleSelectAsset}
                onCreateAsset={(type) => {
                  void handleCreateAsset(type);
                }}
              />
            </ResizablePanel>

            <ResizableHandle className="w-1 bg-slate-700 hover:bg-blue-500 transition-colors" />

            <ResizablePanel defaultSize={55} minSize={30}>
              <CenterWorkspace
                selectedAsset={selectedAsset}
                project={currentProject}
                dirtyAssetIds={dirtyAssetIds}
                savingAssetIds={savingAssetIds}
                onUpdateScript={handleUpdateScript}
                onUpdateObject={handleUpdateObject}
                onUpdateBuilding={handleUpdateBuilding}
                onSaveAsset={handleSaveAsset}
                onDeleteAsset={handleDeleteAsset}
              />
            </ResizablePanel>

            <ResizableHandle className="w-1 bg-slate-700 hover:bg-blue-500 transition-colors" />

            <ResizablePanel defaultSize={25} minSize={20} maxSize={35}>
              <AIPanel
                onGenerate={handleGenerate}
                isConfigured={Boolean(settings?.openAiConfigured)}
                hasProject={Boolean(currentProject)}
                projectScripts={currentProject.scripts}
                selectedScript={selectedScript}
              />
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          <div className="h-full flex items-center justify-center bg-slate-950 text-white px-6">
            <div className="max-w-xl text-center space-y-4">
              <Hammer className="w-14 h-14 mx-auto text-blue-500" />
              <div className="space-y-2">
                <h2 className="text-2xl font-semibold">Connect DevForge</h2>
                <p className="text-slate-400">
                  Add your credentials to the root .env file, restart the server, then create a project.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                <Button
                  variant="outline"
                  onClick={() => setShowCreateProject(true)}
                  disabled={!settings?.mongoConfigured}
                  className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
                >
                  <FolderPlus className="w-4 h-4 mr-2" />
                  Create Project
                </Button>
              </div>
              <div className="text-sm text-slate-500 space-y-1">
                <p>MongoDB: {settings?.mongoConfigured ? 'configured' : 'not configured'}</p>
                <p>OpenAI: {settings?.openAiConfigured ? 'configured' : 'not configured'}</p>
              </div>
            </div>
          </div>
        )}
      </div>

      <PluginDevTools
        isOpen={showPluginTools}
        onClose={() => setShowPluginTools(false)}
      />

      <CreateProjectDialog
        isOpen={showCreateProject}
        isCreating={isCreatingProject}
        onClose={() => setShowCreateProject(false)}
        onCreate={handleCreateProject}
      />

      <Toaster />
    </div>
  );
}

function buildCreateAssetPayload(projectId: string, type: AssetType) {
  if (type === 'script') {
    return {
      projectId,
      type,
      name: 'NewScript',
      content: buildScriptTemplate('New script'),
      scriptType: 'server',
    };
  }

  if (type === 'object') {
    return {
      projectId,
      type,
      name: 'New Object',
      objectType: 'part',
      properties: {
        size: [1, 1, 1] as [number, number, number],
        color: '#888888',
        material: 'Plastic',
      },
      parts: [],
    };
  }

  return {
    projectId,
    type,
    name: 'New Building',
    buildingType: 'house',
    layout: {
      width: 20,
      height: 20,
      objects: [],
    },
    structure: [],
  };
}

function buildScriptTemplate(prompt: string): string {
  const normalizedPrompt = prompt.trim() || 'New script';

  return `-- ${normalizedPrompt}
-- Add your Lua implementation here.

local function main()
end

main()`;
}

function buildProjectDescription(name: string): string {
  const trimmedName = name.trim();
  return trimmedName
    ? `Workspace for ${trimmedName}`
    : 'Start with an empty workspace and add your own scripts.';
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function serializeScriptContext(script: Script) {
  return {
    id: script.id,
    name: script.name,
    content: script.content,
    scriptType: script.scriptType,
  };
}

function insertAssetIntoProject(
  project: Project,
  type: AssetType,
  asset: Script | GameObject | Building
) {
  if (type === 'script') {
    return { ...project, scripts: [...project.scripts, asset as Script] };
  }

  if (type === 'object') {
    return { ...project, objects: [...project.objects, asset as GameObject] };
  }

  return { ...project, buildings: [...project.buildings, asset as Building] };
}

function replaceAssetInProject(
  project: Project,
  type: AssetType,
  asset: Script | GameObject | Building
) {
  if (type === 'script') {
    return {
      ...project,
      scripts: project.scripts.map((script) => (script.id === asset.id ? (asset as Script) : script)),
    };
  }

  if (type === 'object') {
    return {
      ...project,
      objects: project.objects.map((object) => (object.id === asset.id ? (asset as GameObject) : object)),
    };
  }

  return {
    ...project,
    buildings: project.buildings.map((building) => (building.id === asset.id ? (asset as Building) : building)),
  };
}

function removeAssetFromProject(project: Project, type: AssetType, assetId: string) {
  if (type === 'script') {
    return { ...project, scripts: project.scripts.filter((script) => script.id !== assetId) };
  }

  if (type === 'object') {
    return {
      ...project,
      objects: project.objects.filter((object) => object.id !== assetId),
      buildings: project.buildings.map((building) => ({
        ...building,
        layout: {
          ...building.layout,
          objects: building.layout.objects.filter((entry) => entry.id !== assetId),
        },
      })),
    };
  }

  return { ...project, buildings: project.buildings.filter((building) => building.id !== assetId) };
}

function getAssetFromProject(project: Project, assetRef: { type: AssetType; id: string }) {
  if (assetRef.type === 'script') {
    return project.scripts.find((script) => script.id === assetRef.id);
  }

  if (assetRef.type === 'object') {
    return project.objects.find((object) => object.id === assetRef.id);
  }

  return project.buildings.find((building) => building.id === assetRef.id);
}

function buildAssetUpdatePayload(type: 'script', asset: Script): {
  type: 'script';
  name: string;
  content: string;
  scriptType: string;
};
function buildAssetUpdatePayload(type: 'object', asset: GameObject): {
  type: 'object';
  name: string;
  objectType: string;
  properties: GameObject['properties'];
  parts?: GameObject['parts'];
};
function buildAssetUpdatePayload(type: 'building', asset: Building): {
  type: 'building';
  name: string;
  buildingType: string;
  layout: Building['layout'];
  structure?: Building['structure'];
};
function buildAssetUpdatePayload(
  type: AssetType,
  asset: Script | GameObject | Building
) {
  if (type === 'script') {
    const script = asset as Script;
    return {
      type,
      name: script.name,
      content: script.content,
      scriptType: script.scriptType,
    };
  }

  if (type === 'object') {
    const object = asset as GameObject;
    return {
      type,
      name: object.name,
      objectType: object.type,
      properties: object.properties,
      parts: object.parts,
    };
  }

  const building = asset as Building;
  return {
    type,
    name: building.name,
    buildingType: building.type,
    layout: building.layout,
    structure: building.structure,
  };
}

function buildAssetUpdatePayloadForRef(type: AssetType, asset: Script | GameObject | Building) {
  if (type === 'script') {
    return buildAssetUpdatePayload(type, asset as Script);
  }

  if (type === 'object') {
    return buildAssetUpdatePayload(type, asset as GameObject);
  }

  return buildAssetUpdatePayload(type, asset as Building);
}

function replaceSavedAsset(project: Project, asset: Script | GameObject | Building) {
  if ('content' in asset) {
    return replaceAssetInProject(project, 'script', asset);
  }

  if ('layout' in asset) {
    return replaceAssetInProject(project, 'building', asset);
  }

  return replaceAssetInProject(project, 'object', asset);
}

function markAssetDirty(
  assetId: string,
  setState: Dispatch<SetStateAction<Record<string, boolean>>>
) {
  setState((previousState) => (previousState[assetId] ? previousState : { ...previousState, [assetId]: true }));
}

function clearAssetFlag(
  assetId: string,
  setState: Dispatch<SetStateAction<Record<string, boolean>>>
) {
  setState((previousState) => {
    if (!previousState[assetId]) {
      return previousState;
    }

    const nextState = { ...previousState };
    delete nextState[assetId];
    return nextState;
  });
}

export default App;
