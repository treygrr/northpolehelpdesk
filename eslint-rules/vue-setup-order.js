/*
 * vue-setup-order: the order of a <script setup> block, after imports and macros.
 *
 *   1. everything else: state, computed values, functions
 *   2. watchers: watch, watchEffect, watchPostEffect, watchSyncEffect
 *   3. lifecycle hooks, in the order Vue runs them
 *
 * define-macros-order already keeps defineProps and the other macros at the top.
 */
const WATCHERS = ["watch", "watchEffect", "watchPostEffect", "watchSyncEffect"];
const HOOKS = [
  "onBeforeMount",
  "onMounted",
  "onBeforeUpdate",
  "onUpdated",
  "onActivated",
  "onDeactivated",
  "onBeforeUnmount",
  "onUnmounted",
  "onErrorCaptured",
  "onRenderTracked",
  "onRenderTriggered",
  "onServerPrefetch",
];

/** The name of the function a top-level statement calls, if it's a bare call like `onMounted(...)`. */
function calledName(statement) {
  const call = statement.type === "ExpressionStatement" ? statement.expression : null;

  return call?.type === "CallExpression" && call.callee.type === "Identifier" ? call.callee.name : null;
}

/** Statements rank 0 (anything), 1 (watchers), then 2 and up (hooks in lifecycle order). */
function rankOf(statement) {
  const name = calledName(statement);

  if (WATCHERS.includes(name)) return 1;

  return HOOKS.includes(name) ? 2 + HOOKS.indexOf(name) : 0;
}

const describe = (rank) => {
  if (rank === 0) return "other code";

  return rank === 1 ? "watchers" : HOOKS[rank - 2];
};

export default {
  meta: {
    type: "suggestion",
    docs: {
      description: "Order <script setup>: code, then watchers, then lifecycle hooks in lifecycle order",
    },
    schema: [],
    messages: { order: "{{ current }} must come before {{ previous }}." },
  },
  create(context) {
    if (!context.filename.endsWith(".vue")) return {};

    return {
      Program(program) {
        let highest = 0;

        for (const statement of program.body) {
          if (statement.type === "ImportDeclaration") continue;

          const rank = rankOf(statement);

          if (rank < highest) {
            context.report({
              node: statement,
              messageId: "order",
              data: { current: describe(rank), previous: describe(highest) },
            });
          }

          highest = Math.max(highest, rank);
        }
      },
    };
  },
};
