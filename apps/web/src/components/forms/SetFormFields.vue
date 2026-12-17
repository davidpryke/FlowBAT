<script setup lang="ts">
// The shared fields of ipset/ipsetCreate/tuple/tupleCreate.
import HelpPopover from "../layout/HelpPopover.vue";

const props = defineProps<{ kind: "ipset" | "tuple" }>();
const model = defineModel<{ name: string; note: string; contents: string }>({ required: true });

const isSet = props.kind === "ipset";
const text = isSet
  ? {
      name: "IP Set Name",
      nameHelp: "This is the name that will be referenced in the query builder.",
      noteHelp:
        "These notes are for personal use and can be quickly referenced when examining the list in the IP Sets tab in the navbar.",
      contents: "IP Addresses",
      contentsTitle: "IP addresses",
      contentsHelp:
        "List of IP addresses or CIDR ranges. When sets are specified in the query builder (via Source IP Set, Destination IP Set, or Any IP Set), records that contain matching IP addresses will be displayed.",
    }
  : {
      name: "Tuple File Name",
      nameHelp:
        "This is the name that will be referenced in the query builder. Tuples allow for searching for records based on the 5-tuple, where the values can occur in any direction.",
      noteHelp:
        "These notes are for personal use and can be quickly referenced when examining tuples in the Tuple Files tab.",
      contents: "Tuple Values",
      contentsTitle: "Tuple values",
      contentsHelp:
        "You may enter a list of n-tuples, up to a 5-tuple. You may choose to 2 IP addresses instead of the full 5 tuple to examine records going in either direction or be port specific in order to filter more closely. For more information, see the options in the query builder.",
    };
</script>

<template>
  <div class="panel-heading">
    <div class="form-group">
      <label>{{ text.name }} <HelpPopover :title="text.name" :content="text.nameHelp" /></label>
      <div class="input-group">
        <input v-model="model.name" class="form-control" type="text" name="name" data-testid="set-name" />
        <slot name="nameAddon" />
      </div>
    </div>
  </div>
  <div class="panel-body">
    <div class="form-group mb-3">
      <label>Note <HelpPopover title="Note" :content="text.noteHelp" /></label>
      <textarea v-model="model.note" class="form-control" rows="2" name="note" data-testid="set-note" />
    </div>
    <div class="form-group mb-3">
      <label>{{ text.contents }} <HelpPopover :title="text.contentsTitle" :content="text.contentsHelp" /></label>
      <textarea
        v-model="model.contents"
        class="form-control ipset-contents-editor"
        rows="10"
        name="contents"
        data-testid="set-contents"
      />
    </div>
    <div class="form-group"><slot name="footer" /></div>
  </div>
</template>
