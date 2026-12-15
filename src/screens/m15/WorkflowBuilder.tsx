// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow builder's route** (Phase 4 Task 8c; oaf-ui#120): `/workflows/build/<conversation>` is the
 * builder's canvas (`WorkflowBuilderCanvas`): the workflow page's canvas with ONE right panel, Assistant ·
 * Edit · Steps · History, as the agent builder has it. A build starts in New workflow's "With the
 * assistant" (`m08/NewWorkflowDialog`, oaf-ui#121); `/workflows/build` opens that dialog.
 */

/** `/workflows/build/<conversation>`: the builder's canvas (oaf-ui#120, `WorkflowBuilderCanvas`). */
export { default } from "./WorkflowBuilderCanvas";
export { listAllChanges, workflowOf } from "./builderChanges";
