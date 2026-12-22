import { ImportStore } from "../import/ImportStore.ts";
import { ActionController } from "./ActionController.ts";
import { ImportController } from "./ImportController.ts";

new ActionController().start();
new ImportController(new ImportStore()).start();
