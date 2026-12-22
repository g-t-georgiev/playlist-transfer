import { PRIVACY_OPTIONS, type Privacy } from "../../core/playlist.ts";
import { createElement, uniqueId, type Component } from "./dom.ts";

export const PRIVACY_LABELS: Record<Privacy, string> = {
  private: "Private",
  unlisted: "Unlisted",
  public: "Public",
};

export class PrivacyField implements Component<HTMLFieldSetElement> {
  readonly element: HTMLFieldSetElement;
  readonly #inputs: HTMLInputElement[];

  constructor(value: Privacy) {
    const name = uniqueId("privacy");
    this.#inputs = PRIVACY_OPTIONS.map((option) =>
      createElement("input", { attributes: { type: "radio", name, value: option } }),
    );
    this.element = createElement("fieldset", { className: "pt-field pt-privacy" }, [
      createElement("legend", { text: "Privacy" }),
      createElement(
        "div",
        { className: "pt-segments" },
        this.#inputs.map((input) =>
          createElement("label", {}, [
            input,
            createElement("span", { text: PRIVACY_LABELS[input.value as Privacy] }),
          ]),
        ),
      ),
    ]);
    this.value = value;
  }

  get value(): Privacy {
    return (this.#inputs.find((input) => input.checked)?.value ?? "private") as Privacy;
  }

  set value(value: Privacy) {
    for (const input of this.#inputs) input.checked = input.value === value;
  }

  set disabled(disabled: boolean) {
    this.element.disabled = disabled;
  }
}
