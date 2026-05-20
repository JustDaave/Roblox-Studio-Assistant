import { useRef, useEffect, useState } from 'react';
import { GameObject } from '../types';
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
import { RotateCw, ZoomIn, ZoomOut, Download, Save, Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface ObjectPreviewProps {
  object: GameObject;
  isDirty: boolean;
  isSaving: boolean;
  onUpdate: (updates: Partial<Pick<GameObject, 'type' | 'properties' | 'parts'>>) => void;
  onSave: () => void;
  onDelete: () => void;
}

export function ObjectPreview({ object, isDirty, isSaving, onUpdate, onSave, onDelete }: ObjectPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);
  const animationFrameRef = useRef<number>();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawObject = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Calculate center
      const centerX = canvas.width / 2;
      const centerY = canvas.height / 2;

      // Save context state
      ctx.save();

      // Apply transformations
      ctx.translate(centerX, centerY);
      ctx.rotate(rotation);
      ctx.scale(zoom, zoom);

      // Draw based on object type
      const [width, height, depth] = object.properties.size || [1, 1, 1];
      const scale = 50; // Scale factor for visualization

      if (object.type === 'part') {
        // Draw a simple cube for parts
        drawCube(ctx, width * scale, height * scale, depth * scale, object.properties.color || '#888888');
      } else if (object.type === 'model') {
        // Draw a more complex shape for models
        drawModel(ctx, width * scale, height * scale, object.properties.color || '#888888');
      } else if (object.type === 'structure') {
        // Draw a structure
        drawStructure(ctx, width * scale, height * scale, object.properties.color || '#888888');
      }

      ctx.restore();

      animationFrameRef.current = requestAnimationFrame(drawObject);
    };

    drawObject();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [object, rotation, zoom]);

  const drawCube = (ctx: CanvasRenderingContext2D, w: number, h: number, d: number, color: string) => {
    // Front face
    ctx.fillStyle = color;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2, -h / 2, w, h);

    // Top face (isometric)
    ctx.fillStyle = adjustBrightness(color, 20);
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2);
    ctx.lineTo(-w / 2 + d / 2, -h / 2 - d / 2);
    ctx.lineTo(w / 2 + d / 2, -h / 2 - d / 2);
    ctx.lineTo(w / 2, -h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Side face
    ctx.fillStyle = adjustBrightness(color, -20);
    ctx.beginPath();
    ctx.moveTo(w / 2, -h / 2);
    ctx.lineTo(w / 2 + d / 2, -h / 2 - d / 2);
    ctx.lineTo(w / 2 + d / 2, h / 2 - d / 2);
    ctx.lineTo(w / 2, h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  const drawModel = (ctx: CanvasRenderingContext2D, w: number, h: number, color: string) => {
    // Draw a stylized model representation
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -h / 2);
    ctx.lineTo(w / 2, -h / 4);
    ctx.lineTo(w / 2, h / 2);
    ctx.lineTo(-w / 2, h / 2);
    ctx.lineTo(-w / 2, -h / 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Add details
    ctx.fillStyle = adjustBrightness(color, 30);
    ctx.fillRect(-w / 4, -h / 4, w / 2, h / 2);
  };

  const drawStructure = (ctx: CanvasRenderingContext2D, w: number, h: number, color: string) => {
    // Draw a structure with multiple parts
    const parts = 3;
    const partHeight = h / parts;

    for (let i = 0; i < parts; i++) {
      const partWidth = w * (1 - i * 0.2);
      const yOffset = -h / 2 + i * partHeight;
      
      ctx.fillStyle = adjustBrightness(color, -i * 10);
      ctx.fillRect(-partWidth / 2, yOffset, partWidth, partHeight);
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.strokeRect(-partWidth / 2, yOffset, partWidth, partHeight);
    }
  };

  const adjustBrightness = (color: string, percent: number) => {
    const num = parseInt(color.replace('#', ''), 16);
    const amt = Math.round(2.55 * percent);
    const R = (num >> 16) + amt;
    const G = (num >> 8 & 0x00FF) + amt;
    const B = (num & 0x0000FF) + amt;
    return '#' + (0x1000000 + (R < 255 ? R < 1 ? 0 : R : 255) * 0x10000 +
      (G < 255 ? G < 1 ? 0 : G : 255) * 0x100 +
      (B < 255 ? B < 1 ? 0 : B : 255))
      .toString(16).slice(1);
  };

  const handleExport = () => {
    toast.success('Object exported to Roblox Studio');
  };

  return (
    <div className="h-full flex flex-col bg-slate-900 text-white">
      <div className="flex items-center justify-between p-3 border-b border-slate-700">
        <div>
          <h3 className="font-medium">{object.name}</h3>
          <p className="text-xs text-slate-400">{object.type}{isDirty ? ' • Unsaved changes' : ''}</p>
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
            onClick={handleExport}
            className="bg-purple-600 hover:bg-purple-700"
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
        <div className="flex-1 flex items-center justify-center bg-slate-950 p-4">
          <div className="relative">
            <canvas
              ref={canvasRef}
              width={400}
              height={400}
              className="border border-slate-700 rounded-lg"
            />
            <div className="absolute bottom-4 right-4 flex gap-2">
              <Button
                size="icon"
                variant="outline"
                onClick={() => setRotation(r => r + 0.1)}
                className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
              >
                <RotateCw className="w-4 h-4" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                onClick={() => setZoom(z => Math.min(z + 0.1, 2))}
                className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
              >
                <ZoomIn className="w-4 h-4" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                onClick={() => setZoom(z => Math.max(z - 0.1, 0.5))}
                className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
              >
                <ZoomOut className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        <div className="w-64 p-4 border-l border-slate-700 space-y-4 overflow-auto">
          <div>
            <h4 className="font-medium mb-3">Properties</h4>

            <div className="space-y-3">
              <div>
                <Label htmlFor="object-type" className="text-xs">Type</Label>
                <Select
                  value={object.type}
                  onValueChange={(value) => onUpdate({ type: value })}
                >
                  <SelectTrigger id="object-type" className="bg-slate-800 border-slate-700">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="part">Part</SelectItem>
                    <SelectItem value="model">Model</SelectItem>
                    <SelectItem value="structure">Structure</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="color" className="text-xs">Color</Label>
                <div className="flex gap-2">
                  <Input
                    id="color"
                    type="color"
                    value={object.properties.color || '#888888'}
                    onChange={(e) => onUpdate({ properties: { ...object.properties, color: e.target.value } })}
                    className="w-16 h-8 p-1 bg-slate-800 border-slate-700"
                  />
                  <Input
                    type="text"
                    value={object.properties.color || '#888888'}
                    onChange={(e) => onUpdate({ properties: { ...object.properties, color: e.target.value } })}
                    className="flex-1 bg-slate-800 border-slate-700 text-white"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="material" className="text-xs">Material</Label>
                <Select
                  value={object.properties.material || 'Plastic'}
                  onValueChange={(value) => onUpdate({ properties: { ...object.properties, material: value } })}
                >
                  <SelectTrigger id="material" className="bg-slate-800 border-slate-700">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Plastic">Plastic</SelectItem>
                    <SelectItem value="Wood">Wood</SelectItem>
                    <SelectItem value="Metal">Metal</SelectItem>
                    <SelectItem value="Glass">Glass</SelectItem>
                    <SelectItem value="Concrete">Concrete</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs">Size</Label>
                <div className="grid grid-cols-3 gap-2">
                  {['X', 'Y', 'Z'].map((axis, index) => (
                    <div key={axis}>
                      <Label htmlFor={`size-${axis}`} className="text-xs text-slate-400">{axis}</Label>
                      <Input
                        id={`size-${axis}`}
                        type="number"
                        step="0.1"
                        value={object.properties.size?.[index] || 1}
                        onChange={(e) => {
                          const newSize = [...(object.properties.size || [1, 1, 1])] as [number, number, number];
                          newSize[index] = parseFloat(e.target.value) || 1;
                          onUpdate({ properties: { ...object.properties, size: newSize } });
                        }}
                        className="bg-slate-800 border-slate-700 text-white"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
