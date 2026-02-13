declare module "pagedjs" {
  // Minimal typing for our use case.
  export type Stylesheet = string | Record<string, string>;

  export class Previewer {
    preview(content: HTMLElement, stylesheets?: Stylesheet[], target?: HTMLElement): Promise<unknown>;
  }
}
