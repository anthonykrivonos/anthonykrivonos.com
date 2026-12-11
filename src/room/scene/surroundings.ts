/**
 * The light that reaches a surface from the rest of the room: what has bounced
 * off the walls and the desk, and what the surface reflects of them. The room
 * is photographed from the inside, in six directions, and the six pictures are
 * filtered into one that can be asked how much light arrives from any
 * direction, sharply or softly.
 */
import {
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  type Vector3,
  type Texture,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { canvasFor } from "./pipeline.ts";

/**
 * Pixels along each side of each photograph. The light of a room is soft; it does not need many.
 */
const SIZE = 128;
/** The six ways the photographs face, and which way is up in each. */
const WAYS: [towards: [number, number, number], up: [number, number, number]][] = [
  [
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [-1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [0, 0, -1],
  ],
  [
    [0, -1, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 0, -1],
    [0, 1, 0],
  ],
];

export class Surroundings {
  private readonly sides = WAYS.map(() => canvasFor(SIZE));
  private readonly views: PerspectiveCamera[];
  /** The six photographs, put together again as the inside of a box, for the filter to look at. */
  private readonly box = new Scene();
  private readonly filter: PMREMGenerator;
  private filtered: WebGLRenderTarget;

  constructor(
    private readonly renderer: WebGLRenderer,
    from: Vector3,
  ) {
    this.filter = new PMREMGenerator(renderer);
    this.views = WAYS.map(([towards, up], i) => {
      const view = new PerspectiveCamera(90, 1, 0.05, 20);
      view.position.copy(from);
      view.up.set(...up);
      view.lookAt(from.x + towards[0], from.y + towards[1], from.z + towards[2]);
      view.updateMatrixWorld();
      const side = new Mesh(
        new PlaneGeometry(2, 2),
        new MeshBasicMaterial({ map: this.sides[i]!.texture }),
      );
      side.position.set(...towards);
      side.quaternion.copy(view.quaternion);
      this.box.add(side);
      return view;
    });
    // Until the room has been photographed it gives no light. But there is a picture of none, so
    // that every shader is compiled expecting one.
    this.filtered = this.filter.fromScene(new Scene());
  }

  get light(): Texture {
    return this.filtered.texture;
  }

  /** Photographs `scene` afresh. */
  gather(scene: Scene): Texture {
    const { renderer } = this;
    this.views.forEach((view, i) => {
      renderer.setRenderTarget(this.sides[i]!);
      renderer.clear();
      renderer.render(scene, view);
    });
    const next = this.filter.fromScene(this.box, 0, 0.1, 10);
    this.filtered.dispose();
    this.filtered = next;
    return next.texture;
  }
}
