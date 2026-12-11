<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";

/** A menu-bar button that opens a menu. It closes on a click outside, on Escape, or when an item is chosen. */
const props = defineProps<{ id: string; label: string; current?: boolean; end?: boolean }>();
const open = ref(false);
const btn = ref<HTMLButtonElement>();
const root = ref<HTMLElement>();

const close = () => (open.value = false);

async function toggle(e: MouseEvent) {
  open.value = !open.value;

  // Keyboard users land on the first item.
  if (open.value && e.detail === 0) {
    await nextTick();
    root.value?.querySelector<HTMLElement>(".menu a, .menu button")?.focus();
  }
}

const outside = (e: MouseEvent) => {
  if (open.value && !root.value?.contains(e.target as Node)) close();
};

const esc = (e: KeyboardEvent) => {
  if (e.key === "Escape" && open.value) {
    close();
    btn.value?.focus();
  }
};

onMounted(() => {
  document.addEventListener("click", outside);
  addEventListener("keydown", esc);
});

onBeforeUnmount(() => {
  document.removeEventListener("click", outside);
  removeEventListener("keydown", esc);
});
</script>

<template>
  <div ref="root" :class="['dd', { 'dd-end': props.end }]">
    <button
      ref="btn"
      type="button"
      :class="['tabbtn', { cur: props.current }]"
      aria-haspopup="true"
      :aria-expanded="open"
      :aria-controls="props.id"
      @click="toggle"
    >
      <slot name="label">{{ props.label }}</slot>
      <svg viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
    </button>
    <div v-if="open" :id="props.id" :class="['menu', { 'menu-end': props.end }]">
      <slot :close="close" />
    </div>
  </div>
</template>
