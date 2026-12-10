<script setup lang="ts">
import { computed, ref } from "vue";
import { S, act, fmtD, toast } from "../../lib/store";
import { follow } from "../../lib/forms";

const props = defineProps<{ date: string }>();
const MAX_BYTES = 4_000_000;

const tune = computed(() => S.tunes[props.date]);
const form = follow(
  () => [props.date, tune.value],
  () => ({
    start: Number(tune.value?.start) || 0,
    answers: (tune.value?.answers || []).join("\n"),
    hint: tune.value?.hint || "",
  }),
);
const fileInput = ref<HTMLInputElement>();

async function save() {
  const file = fileInput.value?.files?.[0];
  const fd = new FormData();

  fd.append("date", props.date);
  fd.append("start", String(form.start || 0));
  fd.append("hint", form.hint.trim());
  fd.append("answers", form.answers);

  if (file) {
    if (file.size > MAX_BYTES) return toast("That file is too large. Trim the clip to under 4 MB.");

    fd.append("file", file, file.name);
    toast("Uploading clip…");
  }

  if ((await act("host/tune", fd, "Tune saved")) && fileInput.value) fileInput.value.value = "";
}
</script>

<template>
  <div class="panel">
    <h3>Tune for {{ fmtD(date) }}</h3>
    <p class="small muted">
      {{ tune ? "A clip is posted. Uploading replaces it." : "No clip yet." }}
      Upload an MP3 or similar; players hear 3 seconds from the start point.
    </p>
    <label for="hTf">Audio file</label>
    <input id="hTf" ref="fileInput" type="file" accept="audio/*,video/mp4" />
    <label for="hTs">Start at (seconds)</label>
    <input id="hTs" v-model.number="form.start" type="number" min="0" step="0.5" />
    <label for="hTa">Accepted answers, one per line</label>
    <textarea id="hTa" v-model="form.answers" placeholder="Jingle Bell Rock" />
    <label for="hTh">Hint (optional)</label>
    <input id="hTh" v-model="form.hint" />
    <div class="row mt">
      <button @click="save">Save tune</button>
      <button v-if="tune" class="ghost" @click="act('host/tune-delete', { date }, 'Clip removed')">
        Remove clip
      </button>
    </div>
    <p class="small muted">
      Answers stay on the server, so players can't peek. To change answers without a new file, leave the file
      empty.
    </p>
  </div>
</template>
