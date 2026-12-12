import { Camera } from '../camera/Camera';
import { DEFAULT_RENDER_LAYERS, RenderLayerDefinition, RenderLayerId } from '../rendering/RenderLayers';
import { IRenderBackend } from '../rendering/Renderer';

export class WorldLayers {
  private layerDefs = new Map<RenderLayerId, RenderLayerDefinition>();

  constructor(private readonly renderer: IRenderBackend) {
    for (const def of DEFAULT_RENDER_LAYERS) {
      this.layerDefs.set(def.id, { ...def });
    }
  }

  setParallaxFactor(id: RenderLayerId, parallaxX: number, parallaxY: number): void {
    const def = this.layerDefs.get(id);
    if (def) {
      this.layerDefs.set(id, { ...def, parallaxX, parallaxY });
    }
  }

  getLayerDefinition(id: RenderLayerId): RenderLayerDefinition | undefined {
    return this.layerDefs.get(id);
  }

  /**
   * Applies camera position, zoom, rotation, and per-layer parallax factors to every world-space render layer.
   */
  syncWithCamera(camera: Camera): void {
    const cx = camera.getEffectiveX();
    const cy = camera.getEffectiveY();
    const halfW = camera.viewportWidth * 0.5;
    const halfH = camera.viewportHeight * 0.5;
    const zoom = camera.zoom;
    const rot = camera.getEffectiveRotation();

    for (const def of this.layerDefs.values()) {
      if (def.space !== 'world') continue;
      const container = this.renderer.getLayer(def.id);
      container.scale.set(zoom);
      container.rotation = -rot;
      container.pivot.set(cx * def.parallaxX, cy * def.parallaxY);
      container.position.set(halfW, halfH);
    }
  }
}
