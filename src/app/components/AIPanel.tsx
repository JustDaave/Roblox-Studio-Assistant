import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { ScrollArea } from './ui/scroll-area';
import { Checkbox } from './ui/checkbox';
import { Sparkles, Loader2, FileCode, Box, Building, Wand2 } from 'lucide-react';
import { AssetType, Script } from '../types';
import { toast } from 'sonner';

interface AIPanelProps {
  onGenerate: (input: {
    assetType: AssetType;
    prompt: string;
    mode: 'create' | 'edit-script';
    targetScriptId?: string;
    contextScriptIds: string[];
  }) => Promise<void>;
  isConfigured: boolean;
  hasProject: boolean;
  projectScripts: Script[];
  selectedScript: Script | null;
}

export function AIPanel({
  onGenerate,
  isConfigured,
  hasProject,
  projectScripts,
  selectedScript,
}: AIPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState<'create' | 'edit-script'>('create');
  const [selectedType, setSelectedType] = useState<AssetType>('script');
  const [targetScriptId, setTargetScriptId] = useState<string>('');
  const [contextScriptIds, setContextScriptIds] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    if (selectedScript) {
      setTargetScriptId(selectedScript.id);
    }
  }, [selectedScript]);

  useEffect(() => {
    if (mode === 'edit-script') {
      setSelectedType('script');
    }
  }, [mode]);

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      toast.error('Please enter a prompt');
      return;
    }

    if (!hasProject) {
      toast.error('Create or load a project first');
      return;
    }

    if (!isConfigured) {
      toast.error('Add your OpenAI API key in the root .env file and restart the server');
      return;
    }

    if (mode === 'edit-script' && !targetScriptId) {
      toast.error('Select a script to edit');
      return;
    }

    setIsGenerating(true);

    try {
      await onGenerate({
        assetType: mode === 'edit-script' ? 'script' : selectedType,
        prompt,
        mode,
        targetScriptId: mode === 'edit-script' ? targetScriptId : undefined,
        contextScriptIds,
      });
      toast.success(mode === 'edit-script' ? 'AI script edit ready to review and save' : `${selectedType.charAt(0).toUpperCase() + selectedType.slice(1)} generated successfully!`);
      setPrompt('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Generation failed');
    } finally {
      setIsGenerating(false);
    }
  };

  const assetTypes = [
    { value: 'script' as AssetType, label: 'Script', icon: FileCode, color: 'text-blue-500', disabled: false },
    { value: 'object' as AssetType, label: 'Object', icon: Box, color: 'text-purple-500', disabled: true },
    { value: 'building' as AssetType, label: 'Building', icon: Building, color: 'text-green-500', disabled: true },
  ];

  const availableContextScripts = projectScripts.filter((script) => script.id !== targetScriptId);

  const toggleContextScript = (scriptId: string, checked: boolean) => {
    setContextScriptIds((previousIds) =>
      checked ? [...previousIds, scriptId] : previousIds.filter((id) => id !== scriptId)
    );
  };

  return (
    <div className="h-full flex flex-col bg-slate-900 text-white">
      <div className="p-4 border-b border-slate-700">
        <div className="flex items-center gap-2 mb-2">
          <Sparkles className="w-5 h-5 text-yellow-400" />
          <h2 className="font-semibold">AI Assistant</h2>
        </div>
        <p className="text-xs text-slate-400">
          Create new assets or revise an existing script with a project-aware workflow
        </p>
      </div>

      <div className="flex-1 overflow-auto p-4 space-y-4">
        <div className="space-y-2">
          <Label>Mode</Label>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={mode === 'create' ? 'default' : 'outline'}
              onClick={() => setMode('create')}
              className={mode === 'create' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'}
            >
              <Sparkles className="w-4 h-4 mr-2" />
              Create New
            </Button>
            <Button
              type="button"
              variant={mode === 'edit-script' ? 'default' : 'outline'}
              onClick={() => setMode('edit-script')}
              className={mode === 'edit-script' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'}
            >
              <Wand2 className="w-4 h-4 mr-2" />
              Edit Script
            </Button>
          </div>
        </div>

        {mode === 'create' ? (
          <div className="space-y-2">
            <Label htmlFor="asset-type">Asset Type</Label>
            <Select value={selectedType} onValueChange={(value) => setSelectedType(value as AssetType)}>
              <SelectTrigger id="asset-type" className="bg-slate-800 border-slate-700">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assetTypes.map((type) => {
                  const Icon = type.icon;
                  return (
                    <SelectItem key={type.value} value={type.value} disabled={type.disabled}>
                      <div className="flex items-center gap-2">
                        <Icon className={`w-4 h-4 ${type.color}`} />
                        <span>{type.label}{type.disabled ? ' (coming soon)' : ''}</span>
                      </div>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            <p className="text-xs text-slate-500">
              Object and building generation are temporarily disabled.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="target-script">Target Script</Label>
            <Select value={targetScriptId} onValueChange={setTargetScriptId}>
              <SelectTrigger id="target-script" className="bg-slate-800 border-slate-700">
                <SelectValue placeholder="Select a script" />
              </SelectTrigger>
              <SelectContent>
                {projectScripts.map((script) => (
                  <SelectItem key={script.id} value={script.id}>
                    {script.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="prompt">Prompt</Label>
          <Textarea
            id="prompt"
            placeholder={mode === 'edit-script'
              ? 'Describe how the selected script should change...'
              : `Describe the ${selectedType} you want to create...`}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={6}
            className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 resize-none"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label>Script Context</Label>
            <span className="text-xs text-slate-500">{contextScriptIds.length} selected</span>
          </div>
          <div className="rounded-lg border border-slate-700 bg-slate-950/60">
            <ScrollArea className="h-40">
              <div className="space-y-2 p-3">
                {availableContextScripts.length === 0 ? (
                  <p className="text-xs text-slate-500">No additional scripts available for context.</p>
                ) : (
                  availableContextScripts.map((script) => (
                    <label
                      key={script.id}
                      className="flex cursor-pointer items-start gap-3 rounded-md border border-transparent px-2 py-2 hover:border-slate-700 hover:bg-slate-900"
                    >
                      <Checkbox
                        checked={contextScriptIds.includes(script.id)}
                        onCheckedChange={(checked) => toggleContextScript(script.id, checked === true)}
                        className="mt-0.5 border-slate-600"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-white">{script.name}</span>
                        <span className="block truncate text-xs text-slate-500">{script.scriptType} script</span>
                      </span>
                    </label>
                  ))
                )}
              </div>
            </ScrollArea>
          </div>
        </div>

        <Button
          onClick={handleGenerate}
          disabled={isGenerating || !prompt.trim() || !hasProject || !isConfigured || (mode === 'edit-script' && !targetScriptId)}
          className="w-full bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              {mode === 'edit-script' ? 'Preparing edit...' : 'Generating...'}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 mr-2" />
              {mode === 'edit-script'
                ? 'Apply AI Script Edit'
                : `Generate ${selectedType.charAt(0).toUpperCase() + selectedType.slice(1)}`}
            </>
          )}
        </Button>

        <div className="p-3 rounded-lg bg-blue-900/20 border border-blue-800/30">
          <p className="text-xs text-blue-300">
            <strong>Pro Tip:</strong> Add related scripts as context when you want the AI to keep APIs,
            naming, or cross-script behavior consistent.
          </p>
        </div>

        {!isConfigured ? (
          <div className="p-3 rounded-lg bg-amber-900/20 border border-amber-700/40">
            <p className="text-xs text-amber-200">
              Add your OpenAI credentials in the root .env file and restart the server to enable generation.
            </p>
          </div>
        ) : null}
      </div>

      <div className="p-4 border-t border-slate-700">
        <div className="text-xs text-slate-500 text-center">
          Powered by LangGraph and AI • Roblox Studio Integration
        </div>
      </div>
    </div>
  );
}
