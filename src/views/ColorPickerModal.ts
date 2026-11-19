import { App, Modal, Setting } from "obsidian";
import { PREDEFINED_COLORS } from "src/constants/Predefined";
import { randomColor } from "src/stores/SpaceStore";

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Vertical Tabs X: pick the colour of a group or sub-group with an RGB
 * colour wheel, a preset swatch, at random, or clear it.
 */
export class ColorPickerModal extends Modal {
	private current: string | undefined;
	private onPick: (color: string) => void;

	constructor(
		app: App,
		current: string | undefined,
		onPick: (color: string) => void
	) {
		super(app);
		this.current = current;
		this.onPick = onPick;
	}

	private pick(color: string) {
		this.current = color;
		this.onPick(color);
		this.render();
	}

	onOpen() {
		this.setTitle("Group color");
		this.containerEl.addClass("vt-color-picker-modal");
		this.render();
	}

	private render() {
		const { contentEl } = this;
		contentEl.empty();

		new Setting(contentEl)
			.setName("Custom color")
			.setDesc("Open the color wheel and pick any color.")
			.addColorPicker((picker) =>
				picker
					.setValue(
						this.current && HEX.test(this.current)
							? this.current
							: "#4a90e2"
					)
					.onChange((value) => {
						this.current = value;
						this.onPick(value);
					})
			);

		const presets = new Setting(contentEl).setName("Presets");
		const swatches = presets.controlEl.createDiv("vt-color-swatches");
		for (const [name, color] of PREDEFINED_COLORS) {
			const swatch = swatches.createEl("button", {
				cls: "vt-color-swatch",
				attr: { "aria-label": name },
			});
			swatch.style.backgroundColor = color;
			swatch.addEventListener("click", () => this.pick(color));
		}

		new Setting(contentEl)
			.addButton((button) =>
				button
					.setButtonText("Random")
					.onClick(() => this.pick(randomColor()))
			)
			.addButton((button) =>
				button.setButtonText("No color").onClick(() => this.pick(""))
			)
			.addButton((button) =>
				button
					.setButtonText("Done")
					.setCta()
					.onClick(() => this.close())
			);
	}

	onClose() {
		this.contentEl.empty();
	}
}
