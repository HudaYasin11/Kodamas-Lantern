export const Scene = Object.freeze({
    BOOT: "BOOT", INTRO: "INTRO", MENU: "MENU", GAME: "GAME",
});

export class SceneManager {
    constructor(root) {
        this.screens = new Map(
            [...root.querySelectorAll("[data-scene]")].map(node => [node.dataset.scene, node]),
        );
        this.show(Scene.BOOT);
    }

    show(scene) {
        if (!this.screens.has(scene)) throw new Error(`Unknown scene: ${scene}`);
        this.current = scene;
        for (const [name, node] of this.screens) node.hidden = name !== scene;
        if (scene !== Scene.BOOT) this.screens.get(scene).querySelector("button")?.focus();
    }
}

