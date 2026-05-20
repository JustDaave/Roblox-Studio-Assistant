import {
  AppSettings,
  AssetType,
  Building,
  GenerateAssetInput,
  GameObject,
  GeneratedAssetResponse,
  Project,
  Script,
} from './types';

type AssetPayload =
  | {
      projectId: string;
      type: 'script';
      name: string;
      content: string;
      scriptType: string;
    }
  | {
      projectId: string;
      type: 'object';
      name: string;
      objectType: string;
      properties: GameObject['properties'];
      parts?: GameObject['parts'];
    }
  | {
      projectId: string;
      type: 'building';
      name: string;
      buildingType: string;
      layout: Building['layout'];
      structure?: Building['structure'];
    };

type AssetUpdatePayload =
  | {
      type: 'script';
      name: string;
      content: string;
      scriptType: string;
    }
  | {
      type: 'object';
      name: string;
      objectType: string;
      properties: GameObject['properties'];
      parts?: GameObject['parts'];
    }
  | {
      type: 'building';
      name: string;
      buildingType: string;
      layout: Building['layout'];
      structure?: Building['structure'];
    };

export async function getSettings() {
  return request<AppSettings>('/api/settings');
}

export async function getProjects() {
  return request<Project[]>('/api/projects');
}

export async function createProject(input: { name: string; description: string }) {
  return request<Project>('/api/projects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function createAsset(input: AssetPayload) {
  return request<Script | GameObject | Building>('/api/assets', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateAsset(assetId: string, input: AssetUpdatePayload) {
  return request<Script | GameObject | Building>(`/api/assets/${assetId}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export async function deleteAsset(assetId: string) {
  return request<{ id: string }>(`/api/assets/${assetId}`, {
    method: 'DELETE',
  });
}

export async function generateAsset(input: GenerateAssetInput) {
  return request<GeneratedAssetResponse>('/api/generate', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

async function request<T>(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || 'Request failed');
  }

  return payload as T;
}