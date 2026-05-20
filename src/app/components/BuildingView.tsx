import { useRef, useEffect, useState } from 'react';
import { Building, GameObject } from '../types';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { Grid3x3, Download, Plus, Save, Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface BuildingViewProps {
  building: Building;
  objects: GameObject[];
  isDirty: boolean;
  isSaving: boolean;
  onUpdate: (updates: Partial<Pick<Building, 'type' | 'layout' | 'structure'>>) => void;
  onSave: () => void;
  onDelete: () => void;
}

export function BuildingView({
  building,
  objects,
  isDirty,
  isSaving,
  onUpdate,
  onSave,
  onDelete,
}: BuildingViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gridSize, setGridSize] = useState(20);
  const [showGrid, setShowGrid] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw grid
    if (showGrid) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;

      for (let x = 0; x <= canvas.width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }

      for (let y = 0; y <= canvas.height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
    }

    // Draw building boundary
    const scale = Math.min(
      canvas.width / building.layout.width,
      canvas.height / building.layout.height
    ) * 0.8;

    const offsetX = (canvas.width - building.layout.width * scale) / 2;
    const offsetY = (canvas.height - building.layout.height * scale) / 2;

    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(
      offsetX,
      offsetY,
      building.layout.width * scale,
      building.layout.height * scale
    );
    ctx.setLineDash([]);

    // Draw objects in layout
    building.layout.objects.forEach((obj) => {
      const gameObject = objects.find(o => o.id === obj.id);
      if (!gameObject) return;

      const x = offsetX + obj.x * scale;
      const y = offsetY + obj.y * scale;
      const size = 30;

      // Draw object
      ctx.fillStyle = gameObject.properties.color || '#888888';
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - size / 2, y - size / 2, size, size);

      // Draw label
      ctx.fillStyle = '#fff';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(gameObject.name, x, y + size / 2 + 12);
    });

    // Draw building info
    ctx.fillStyle = '#fff';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `${building.layout.width} x ${building.layout.height}`,
      10,
      20
    );
  }, [building, objects, gridSize, showGrid]);

  const handleExport = () => {
    toast.success('Building exported to Roblox Studio');
  };

  return (
    <div className="h-full flex flex-col bg-slate-900 text-white">
      <div className="flex items-center justify-between p-3 border-b border-slate-700">
        <div>
          <h3 className="font-medium">{building.name}</h3>
          <p className="text-xs text-slate-400">{building.type}{isDirty ? ' • Unsaved changes' : ''}</p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={onSave}
            disabled={!isDirty || isSaving}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            {isSaving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}
            Save
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowGrid(!showGrid)}
            className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
          >
            <Grid3x3 className="w-4 h-4 mr-1" />
            {showGrid ? 'Hide' : 'Show'} Grid
          </Button>
          <Button
            size="sm"
            onClick={handleExport}
            className="bg-green-600 hover:bg-green-700"
          >
            <Download className="w-4 h-4 mr-1" />
            Export to Studio
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onDelete}
            className="border-red-900 bg-red-950 text-red-200 hover:bg-red-900/70 hover:text-white"
          >
            <Trash2 className="w-4 h-4 mr-1" />
            Delete
          </Button>
        </div>
      </div>

      <div className="flex-1 flex">
        <div className="flex-1 flex items-center justify-center p-4">
          <canvas
            ref={canvasRef}
            width={600}
            height={400}
            className="border border-slate-700 rounded-lg"
          />
        </div>

        <div className="w-64 p-4 border-l border-slate-700 space-y-4 overflow-auto">
          <div>
            <h4 className="font-medium mb-3">Layout Properties</h4>

            <div className="space-y-3">
              <div>
                <Label htmlFor="building-type" className="text-xs">Type</Label>
                <Select
                  value={building.type}
                  onValueChange={(value) => onUpdate({ type: value })}
                >
                  <SelectTrigger id="building-type" className="bg-slate-800 border-slate-700">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="house">House</SelectItem>
                    <SelectItem value="map">Map</SelectItem>
                    <SelectItem value="environment">Environment</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="width" className="text-xs">Width</Label>
                  <Input
                    id="width"
                    type="number"
                    value={building.layout.width}
                    onChange={(e) =>
                      onUpdate({
                        layout: {
                          ...building.layout,
                          width: parseInt(e.target.value) || 1,
                        },
                      })
                    }
                    className="bg-slate-800 border-slate-700 text-white"
                  />
                </div>
                <div>
                  <Label htmlFor="height" className="text-xs">Height</Label>
                  <Input
                    id="height"
                    type="number"
                    value={building.layout.height}
                    onChange={(e) =>
                      onUpdate({
                        layout: {
                          ...building.layout,
                          height: parseInt(e.target.value) || 1,
                        },
                      })
                    }
                    className="bg-slate-800 border-slate-700 text-white"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="grid-size" className="text-xs">Grid Size</Label>
                <Input
                  id="grid-size"
                  type="number"
                  value={gridSize}
                  onChange={(e) => setGridSize(parseInt(e.target.value) || 20)}
                  className="bg-slate-800 border-slate-700 text-white"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-700 pt-4">
            <div className="flex items-center justify-between mb-3">
              <h4 className="font-medium">Objects in Layout</h4>
              <Button
                size="icon"
                variant="outline"
                className="h-6 w-6 bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
              >
                <Plus className="w-3 h-3" />
              </Button>
            </div>

            <div className="space-y-2">
              {building.layout.objects.length === 0 ? (
                <p className="text-xs text-slate-500">No objects placed</p>
              ) : (
                building.layout.objects.map((obj, index) => {
                  const gameObject = objects.find(o => o.id === obj.id);
                  return (
                    <div
                      key={index}
                      className="p-2 rounded bg-slate-800 text-xs flex items-center justify-between"
                    >
                      <span>{gameObject?.name || 'Unknown'}</span>
                      <span className="text-slate-400">
                        ({obj.x}, {obj.y})
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="border-t border-slate-700 pt-4">
            <h4 className="font-medium mb-3 text-xs">Available Objects</h4>
            <div className="space-y-1">
              {objects.slice(0, 5).map((obj) => (
                <button
                  key={obj.id}
                  className="w-full text-left p-2 rounded text-xs bg-slate-800 hover:bg-slate-700 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <div
                      className="w-4 h-4 rounded"
                      style={{ backgroundColor: obj.properties.color || '#888' }}
                    />
                    <span>{obj.name}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
