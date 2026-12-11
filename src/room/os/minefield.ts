/** The rules of Mines, kept apart from how the game is drawn. */

export interface Cell {
  mine: boolean;
  open: boolean;
  flag: boolean;
  /** Mines in the eight cells around this one. */
  around: number;
}

export type State = "ready" | "playing" | "won" | "lost";

export class Minefield {
  cells: Cell[];
  state: State = "ready";
  /** The mine that ended the game. */
  struck = -1;

  /** `random` returns numbers from 0 up to, but not including, 1. */
  constructor(
    readonly width: number,
    readonly height: number,
    readonly mines: number,
    private readonly random: () => number = Math.random,
  ) {
    this.cells = Array.from({ length: width * height }, () => ({
      mine: false,
      open: false,
      flag: false,
      around: 0,
    }));
  }

  get flags(): number {
    return this.cells.filter((cell) => cell.flag).length;
  }

  private neighbours(index: number): number[] {
    const x = index % this.width;
    const y = Math.floor(index / this.width);
    const found: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < this.width && ny < this.height) {
          found.push(ny * this.width + nx);
        }
      }
    }
    return found;
  }

  /**
   * Lays the mines once the first cell is chosen, so that it and the cells around it are always
   * clear.
   */
  private lay(first: number) {
    const clear = new Set([first, ...this.neighbours(first)]);
    const free = this.cells.map((_, index) => index).filter((index) => !clear.has(index));
    for (let placed = 0; placed < this.mines && free.length; placed++) {
      const [index] = free.splice(Math.floor(this.random() * free.length), 1);
      this.cells[index!]!.mine = true;
    }
    this.cells.forEach((cell, index) => {
      cell.around = this.neighbours(index).filter((n) => this.cells[n]!.mine).length;
    });
  }

  private finish() {
    if (this.cells.every((cell) => cell.mine || cell.open)) {
      this.state = "won";
      for (const cell of this.cells) {
        if (cell.mine) {
          cell.flag = true;
        }
      }
    }
  }

  /**
   * Opens a cell, and everything empty around an empty one. False if it was a mine: the game is
   * then lost.
   */
  private dig(index: number): boolean {
    const queue = [index];
    while (queue.length) {
      const at = queue.pop()!;
      const cell = this.cells[at]!;
      if (cell.open || cell.flag) {
        continue;
      }
      cell.open = true;
      if (cell.mine) {
        this.state = "lost";
        this.struck = at;
        return false;
      }
      if (cell.around === 0) {
        queue.push(...this.neighbours(at));
      }
    }
    return true;
  }

  /** Opens a cell. Opening an empty one opens everything empty around it. */
  reveal(index: number): void {
    const cell = this.cells[index];
    if (!cell || cell.open || cell.flag || this.state === "won" || this.state === "lost") {
      return;
    }
    if (this.state === "ready") {
      this.lay(index);
      this.state = "playing";
    }
    if (this.dig(index)) {
      this.finish();
    }
  }

  /** Marks a closed cell as a mine, or takes the mark off. */
  flag(index: number): void {
    const cell = this.cells[index];
    if (!cell || cell.open || this.state === "won" || this.state === "lost") {
      return;
    }
    cell.flag = !cell.flag;
  }

  /** On an open number with that many flags around it, opens the rest of the cells around it. */
  chord(index: number): void {
    const cell = this.cells[index];
    if (!cell?.open || this.state !== "playing") {
      return;
    }
    const around = this.neighbours(index);
    if (around.filter((n) => this.cells[n]!.flag).length !== cell.around) {
      return;
    }
    // Nothing more is opened once a mine has been.
    if (around.every((n) => this.dig(n))) {
      this.finish();
    }
  }
}
