export type AssetType = 'script' | 'object' | 'building';

export interface Script {
  id: string;
  name: string;
  content: string;
  language: 'lua';
  scriptType: string;
  createdAt: string;
}

export interface GameObject {
  id: string;
  name: string;
  type: 'part' | 'model' | 'structure' | string;
  properties: {
    size?: [number, number, number];
    color?: string;
    material?: string;
    position?: [number, number, number];
  };
  parts?: Array<{
    type: string;
    size?: [number, number, number];
    position?: [number, number, number];
  }>;
  preview?: string;
  createdAt: string;
}

export interface Building {
  id: string;
  name: string;
  type: 'house' | 'map' | 'environment' | string;
  layout: {
    width: number;
    height: number;
    objects: Array<{
      id: string;
      x: number;
      y: number;
    }>;
  };
  structure?: Array<{
    type: string;
    position?: [number, number, number];
  }>;
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  userId: string;
  scripts: Script[];
  objects: GameObject[];
  buildings: Building[];
  createdAt: string;
}

export interface GenerationRequest {
  type: AssetType;
  prompt: string;
  projectId: string;
}

export interface ScriptContextInput {
  id?: string;
  name: string;
  content: string;
  scriptType?: string;
}

export interface ProjectContextInput {
  name: string;
  description: string;
}

export interface GenerateAssetInput {
  projectId: string;
  assetType: AssetType;
  prompt: string;
  mode?: 'create' | 'edit-script';
  projectContext?: ProjectContextInput;
  targetScript?: ScriptContextInput;
  contextScripts?: ScriptContextInput[];
}

export interface AppSettings {
  openAiModel: string;
  userId: string;
  mongoConfigured: boolean;
  openAiConfigured: boolean;
}

export interface GeneratedAssetResponse {
  asset: Script | GameObject | Building;
  request: {
    id: string;
    prompt: string;
    result: string;
    assetType: AssetType;
    steps: string[];
    createdAt: string;
  };
}
