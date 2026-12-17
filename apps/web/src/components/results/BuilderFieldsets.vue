<script setup lang="ts">
// Port of client/templates/results/fieldsets (the query builder).
import { computed } from "vue";
import {
  QUERY_TYPES,
  RWCOUNT_LOAD_SCHEMES,
  START_DATE_OFFSETS,
  TUPLE_DIRECTIONS,
  availableChartTypes,
  rwstatsCountModeValueIsEnabled,
  rwstatsPercentageModeValueIsEnabled,
  rwstatsThresholdModeValueIsEnabled,
  setDisplayName,
} from "@flowbat/core";
import type { QueryDto } from "@flowbat/core/api";
import { fieldLabel } from "../../i18n/index.js";
import { RWFILTER_SOURCE } from "../../lib/autocomplete.js";
import { COUNTRY_OPTIONS } from "../../lib/names.js";
import { useQueryActions } from "../../lib/useQueryActions.js";
import { useIPSetsStore, useTuplesStore } from "../../stores/sets.js";
import EditorCheckbox from "../editors/EditorCheckbox.vue";
import EditorDate from "../editors/EditorDate.vue";
import EditorInput from "../editors/EditorInput.vue";
import EditorRadio from "../editors/EditorRadio.vue";
import EditorSelect from "../editors/EditorSelect.vue";
import HelpPopover from "../layout/HelpPopover.vue";
import BuilderField from "./BuilderField.vue";
import FieldCheckboxes from "./FieldCheckboxes.vue";
import FinalQuery from "./FinalQuery.vue";
import OutputField from "./OutputField.vue";
import PresentationFieldset from "./PresentationFieldset.vue";

const props = defineProps<{ query: QueryDto }>();
const actions = useQueryActions(props.query._id);
const ipsets = useIPSetsStore();
const tuples = useTuplesStore();

const expanded = (name: string) => props.query.expandedFieldsets.includes(name);
const ipsetOptions = computed(() => ipsets.list.map((s) => ({ value: s._id, name: setDisplayName(s) })));
const tupleOptions = computed(() => tuples.list.map((s) => ({ value: s._id, name: setDisplayName(s) })));
const typesOptions = QUERY_TYPES.map((t) => ({ value: t, name: t }));
const loadSchemeOptions = RWCOUNT_LOAD_SCHEMES.map((s) => ({ value: s, name: s }));
const tupleDirectionOptions = TUPLE_DIRECTIONS.map((s) => ({ value: s, name: s }));
const startDateOffsets = Object.entries(START_DATE_OFFSETS).map(([name, value]) => ({ name, value }));
const primaryValueOptions = computed(() => props.query.rwstatsValues.map((v) => ({ value: v, name: fieldLabel(v) })));
const chartTypes = computed(() => availableChartTypes(props.query.output) ?? []);

const FIELDSETS = [
  { name: "time", title: "Time Range" },
  { name: "host", title: "Host" },
  { name: "port", title: "Port and protocol" },
  { name: "additional", title: "Additional options" },
] as const;

const HELP = {
  startDate:
    "Used to view flow records ranging from a specific start date. Takes the form of YYYY/MM/DD[:HH], where the hour is optional. If specified with an end date, it this will return data for that range. If specified by itself, it will only return data for the start date selected. If no start date is specified, records for the current day will be returned.",
  endDate:
    "Used in conjunction with Start Date to filter based on data returned for a specific time range. Takes the form of YYYY/MM/DD[:HH], where the hour is optional.",
  activeTime:
    "Used to view flow records within a specific time range. Takes the form of YYYY/MM/DD[:HH[:MM[:SS[.ssssss]]]]-YYYY/MM/DD[:HH[:MM[:SS[.ssssss]]]]. Both a start and ending time period must be specified.",
  offset:
    'The Rolling Offset mechanism alters the start and end time upon successive query execution such that the time period of interest is the previous X-minutes from the time of execution. This feature is ideal for generating dashboards for static time intervals where you only care to know what is happening "in the past x-minutes."',
  saddress:
    'Used to view flow records matching a specific source IP address. Can be expressed in the form of a single IP address like "192.168.1.25", or a range of IP addresses in CIDR notation, such as "192.168.1.0/24".',
  sipSet:
    "Used to view flow records matching a group of source IP addresses specified in a saved IP Set. IP Sets can be created from the “IP Sets” page and used to reference commonly filtered hosts. This is often used for referencing local device ranges or specific groupings of devices based on their function, such as HTTP servers.",
  daddress:
    'Used to view flow records matching a specific destination IP address. Can be expressed in the form of a single IP address like "192.168.1.25", or a range of IP addresses in CIDR notation, such as "192.168.1.0/24".',
  dipSet:
    "Used to view flow records matching a group of destination IP addresses specified in a saved IP Set. IP Sets can be created from the “IP Sets” page and used to reference commonly filtered hosts. This is often used for referencing local device ranges or specific groupings of devices based on their function, such as HTTP servers.",
  anyAddress:
    'Used to view flow records matching a specific source or destination IP address. Can be expressed in the form of a single IP address like “192.168.1.25", or a range of IP addresses in CIDR notation, such as "192.168.1.0/24".',
  anySet:
    "Used to view flow records matching a group of source or destination IP addresses specified in a saved IP Set. IP Sets can be created from the “IP Sets” page and used to reference commonly filtered hosts. This is often used for referencing local device ranges or specific groupings of devices based on their function, such as HTTP servers.",
  sport:
    "Used to view flow records matching a source port or group of source ports. Can be expressed as a single port like “80”, or a range of ports like “6300-6309”.",
  flagsAll:
    "Used to view flow records for TCP traffic that contains specified TCP flag values such as SYN, ACK, PSH, etc.",
  dport:
    "Used to view flow records matching a destination port or group of destination ports. Can be expressed as a single port like “80”, or a range of ports like “6300-6309”.",
  protocol:
    "Used to view flow records associated with specific Layer 4 protocols. These values are specified by the protocol’s decimal identification code. For example, TCP is identified by “6” and UDP is identified by “17”. If this field is left blank, all protocols are selected by default.",
  aport:
    "Used to view flow records matching a source or destination port or group of source or destination ports. Can be expressed as a single port like “80”, or a range of ports like “6300-6309”.",
  types:
    'Used to view flow records based on how they are categorized by SiLK. This traffic can fall into multiple buckets, but the most commonly used types include “in” (inbound traffic), "inweb" (inbound web traffic), "out" (outbound traffic), "outweb" (outbound web traffic). Internal and external network segments are defined in your SiLK silk.conf configuration file. If this field is left blank, all types are selected by default.',
  scc: "Used to view flow records from a specific source country. Counties are identified by their official country code. For instance, the United States would be identified by “us”.",
  sensor:
    "Used to view flow records associated with a specific sensor or group of sensors. Sensors are configured in your SiLK sensors.conf configuration file. If this field is left blank, all sensors are selected by default.",
  dcc: "Used to view flow records to a specific destination country. Counties are identified by their official country code. For instance, the United States would be identified by “us”.",
  tupleFile:
    "This switch provides support for partitioning by arbitrary subsets of the basic five-tuple. These are referenced in the Tuple tab in the navbar.",
  tupleDirection:
    "Allows you to change the comparison between the tuple and the SiLK Flow record. This switch allows one to look for traffic in the reverse direction (or both directions) without having to write all of the rules twice.",
  tupleDelimiter:
    "Specifies the character separating the input fields. When the switch is not provided, the default of | is used.",
  tupleFields:
    'These define how to interpret the list of fields (columns) in the Tuple File in the order in which they appear in the file. For instance, if you have two ip addresses, you might use "sip,dip".',
  additionalParameters:
    "Used to specify additional SiLK rwfilter command line options not made available through the FlowBAT interface. This should be used by advanced users only.",
  output:
    'Records - The default output type. Selecting Records allows you to examine each flow record individually. Fields can be altered with checkboxes below the table, columns can be sorted by clicking the column name, and columns can be resorted by click-dragging the column name. Selecting "Stats" allows you to generate statistics based on field and value delimters. For instance, "Top 10 applications by bytes" would have "top" selectied, "count=10", the field "application" and the value "bytes". The "Count" output type lets you view how much data has occurred in specific time intervals known as "bins". The "bin time" defaults to 60 seconds but can be changed. Graphs can be easily generated by selecting "chart" and choosing the desired chart type. The chart is a direct graphical representation of the table mode.',
  stats:
    "These parameters determine how the statistics are to be calculated by selecting Top-N or Bottom-N, and a value to limit the amount of output. Count sets a static limit (top 20 for instance), threshold outputs all results over/under a specific stats VALUE, and percentage prints the bins where the primary value is greater-than (or less-than) N percent of the sum of the primary values across all bins.",
  statsFields:
    "To compute a Top-N or Bottom-N list, the key field(s) must be specified. These are the flow attributes (a.k.a. fields or columns) that make up the key into which flows are binned and statistics are computed from. Bin-time is unique for when time FIELDS are used, to determine the time bin top/bottom-n statistics.",
  statsValues:
    'These options determine how the statistics are calculated (such as if you are looking for top 10 dip by BYTES for example). When computing a Top-N or Bottom-N, all flows that have the same key field(s) will be binned together. For each bin, one or more aggregate values are computed as specified by VALUES, a comma separated list of names. VALUES that are not Records, Packets, or Bytes are instead "distinct" grouping values (such as how many "distinct-dcc" did a user talk to).',
  binSize: "Denote the size of each time bin, in seconds; defaults to 30 seconds.",
  loadScheme:
    "Specify how a flow record that spans multiple bins allocates its bytes and packets among the bins. The default scheme is time-proportional.",
  skipZeroes: "Disable printing of bins with no traffic. By default, all bins are printed.",
};
const EXCLUSIONS_PLACEHOLDER = 'Use "OR" to separate exclusions, for example: --type=7 OR --dport=80';
</script>

<template>
  <div class="builder-fieldsets" data-testid="builder">
    <fieldset v-for="fs in FIELDSETS" :key="fs.name">
      <legend>
        <span
          class="fieldset-toggle"
          :data-fieldset="fs.name"
          :data-testid="'fieldset-toggle-' + fs.name"
          @click="actions.toggleFieldset(query, fs.name)"
        >
          <i class="fa-solid fa-fw" :class="expanded(fs.name) ? 'fa-caret-down' : 'fa-caret-right'" />
          {{ fs.title }}
        </span>
      </legend>
      <template v-if="expanded(fs.name)">
        <!-- Time Range -->
        <template v-if="fs.name === 'time'">
          <template v-if="query.startDateType === 'interval'">
            <div class="row">
              <div class="col-6">
                <div class="form-group">
                  <label class="control-label">
                    Start date (<a
                      href="#"
                      class="dashed"
                      data-testid="switch-to-rolling"
                      @click.prevent="actions.setProperty('startDateType', 'offset')"
                      >switch to rolling</a
                    >)
                    <HelpPopover title="Start date" :content="HELP.startDate" />
                  </label>
                  <div class="input-group">
                    <span class="input-group-text">
                      <EditorCheckbox
                        :value="query.startDateEnabled"
                        data-testid="q-startDateEnabled"
                        @save="(v: boolean) => actions.setProperty('startDateEnabled', v)"
                      />
                    </span>
                    <EditorDate
                      :value="query.startDate"
                      :enabled="query.startDateEnabled"
                      data-testid="q-startDate"
                      @save="(v: string) => actions.setProperty('startDate', v)"
                    />
                  </div>
                </div>
              </div>
              <div class="col-6">
                <div class="form-group">
                  <label class="control-label">End date <HelpPopover title="End Date" :content="HELP.endDate" /></label>
                  <div class="input-group">
                    <span class="input-group-text">
                      <EditorCheckbox
                        :value="query.endDateEnabled"
                        data-testid="q-endDateEnabled"
                        @save="(v: boolean) => actions.setProperty('endDateEnabled', v)"
                      />
                    </span>
                    <EditorDate
                      :value="query.endDate"
                      :enabled="query.endDateEnabled"
                      data-testid="q-endDate"
                      @save="(v: string) => actions.setProperty('endDate', v)"
                    />
                  </div>
                </div>
              </div>
            </div>
            <div class="row">
              <div class="col-6">
                <BuilderField :query="query" prop="activeTime" label="Active time" :help="HELP.activeTime" />
              </div>
            </div>
          </template>
          <div v-if="query.startDateType === 'offset'" class="row">
            <div class="col-6">
              <div class="form-group">
                <label class="control-label">
                  Start date rolling offset from moment of query execution (<a
                    href="#"
                    class="dashed"
                    data-testid="switch-to-interval"
                    @click.prevent="actions.setProperty('startDateType', 'interval')"
                    >switch to interval</a
                  >)
                  <HelpPopover title="Start date rolling offset" :content="HELP.offset" />
                </label>
                <div class="input-group">
                  <span class="input-group-text">
                    <EditorCheckbox
                      :value="query.startDateOffsetEnabled"
                      data-testid="q-startDateOffsetEnabled"
                      @save="(v: boolean) => actions.setProperty('startDateOffsetEnabled', v)"
                    />
                  </span>
                  <EditorInput
                    :value="query.startDateOffset"
                    :enabled="query.startDateOffsetEnabled"
                    data-testid="q-startDateOffset"
                    @save="(v: string) => actions.setProperty('startDateOffset', v)"
                  />
                  <span class="input-group-text">minutes</span>
                </div>
              </div>
            </div>
            <div class="col-6">
              <div class="form-group">
                <label class="control-label">Predefined offsets</label>
                <div class="btn-group d-flex">
                  <button
                    v-for="o in startDateOffsets"
                    :key="o.name"
                    class="btn btn-default"
                    :class="{ active: query.startDateOffset === o.value }"
                    type="button"
                    :data-testid="'offset-' + o.name"
                    @click="actions.setProperty('startDateOffset', o.value)"
                  >
                    {{ o.name }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- Host -->
        <template v-if="fs.name === 'host'">
          <div class="row">
            <div class="col-6"><BuilderField :query="query" prop="saddress" label="Source IP" :help="HELP.saddress" /></div>
            <div class="col-6">
              <BuilderField :query="query" prop="sipSet" label="Source IP Set" :help="HELP.sipSet" kind="select" :options="ipsetOptions" set-kind="ipset" />
            </div>
          </div>
          <div class="row">
            <div class="col-6"><BuilderField :query="query" prop="daddress" label="Destination IP" :help="HELP.daddress" /></div>
            <div class="col-6">
              <BuilderField :query="query" prop="dipSet" label="Destination IP Set" :help="HELP.dipSet" kind="select" :options="ipsetOptions" set-kind="ipset" />
            </div>
          </div>
          <div class="row">
            <div class="col-6"><BuilderField :query="query" prop="anyAddress" label="Any IP" :help="HELP.anyAddress" /></div>
            <div class="col-6">
              <BuilderField :query="query" prop="anySet" label="Any IP Set" :help="HELP.anySet" kind="select" :options="ipsetOptions" set-kind="ipset" />
            </div>
          </div>
        </template>

        <!-- Port and protocol -->
        <template v-if="fs.name === 'port'">
          <div class="row">
            <div class="col-6"><BuilderField :query="query" prop="sport" label="Source port" :help="HELP.sport" /></div>
            <div class="col-6"><BuilderField :query="query" prop="flagsAll" label="Flags" :help="HELP.flagsAll" /></div>
          </div>
          <div class="row">
            <div class="col-6"><BuilderField :query="query" prop="dport" label="Destination port" :help="HELP.dport" /></div>
            <div class="col-6"><BuilderField :query="query" prop="protocol" label="Protocol" :help="HELP.protocol" /></div>
          </div>
          <div class="row">
            <div class="col-6"><BuilderField :query="query" prop="aport" label="Any port" :help="HELP.aport" /></div>
          </div>
        </template>

        <!-- Additional options -->
        <template v-if="fs.name === 'additional'">
          <div class="row">
            <div class="col-6">
              <BuilderField :query="query" prop="types" label="Types" :help="HELP.types" kind="multi" :options="typesOptions" />
            </div>
            <div class="col-6">
              <BuilderField :query="query" prop="scc" label="Source country" :help="HELP.scc" kind="multi" :options="COUNTRY_OPTIONS" />
            </div>
          </div>
          <div class="row">
            <div class="col-6"><BuilderField :query="query" prop="sensor" label="Sensor" :help="HELP.sensor" /></div>
            <div class="col-6">
              <BuilderField :query="query" prop="dcc" label="Destination country" :help="HELP.dcc" kind="multi" :options="COUNTRY_OPTIONS" />
            </div>
          </div>
          <div class="row">
            <div class="col-6">
              <BuilderField :query="query" prop="tupleFile" label="Tuple File" :help="HELP.tupleFile" kind="select" :options="tupleOptions" set-kind="tuple" />
            </div>
            <div class="col-6">
              <BuilderField
                :query="query"
                prop="tupleDirection"
                label="Tuple Direction"
                :help="HELP.tupleDirection"
                kind="select"
                :options="tupleDirectionOptions"
              />
            </div>
          </div>
          <div class="row">
            <div class="col-6">
              <BuilderField :query="query" prop="tupleDelimiter" label="Tuple Delimiter" :help="HELP.tupleDelimiter" />
            </div>
            <div class="col-6"><BuilderField :query="query" prop="tupleFields" label="Tuple Fields" :help="HELP.tupleFields" /></div>
          </div>
          <div class="row">
            <div class="col-12">
              <BuilderField
                :query="query"
                prop="additionalParameters"
                label="Additional parameters"
                :help="HELP.additionalParameters"
                placeholder="Raw command-line options"
                :source="RWFILTER_SOURCE"
              />
            </div>
          </div>
          <div class="row">
            <div class="col-12">
              <BuilderField
                :query="query"
                prop="additionalExclusionsCmd"
                label="Exclusions"
                :placeholder="EXCLUSIONS_PLACEHOLDER"
                :source="RWFILTER_SOURCE"
              />
            </div>
          </div>
        </template>
      </template>
    </fieldset>

    <fieldset>
      <legend>Output type <HelpPopover title="Output Type" :content="HELP.output" /></legend>
      <div class="row">
        <div class="col-6"><OutputField :query="query" /></div>
      </div>
    </fieldset>

    <template v-if="query.output === 'rwstats'">
      <fieldset class="rwstats-parameters">
        <legend>Stats parameters <HelpPopover title="Stats Parameters" :content="HELP.stats" /></legend>
        <div class="row g-2">
          <div class="col-2">
            <div class="direction-input-group">
              <div class="btn-group">
                <button
                  class="btn btn-default"
                  :class="{ active: query.rwstatsDirection === 'top' }"
                  type="button"
                  data-testid="rwstats-top"
                  @click="actions.setProperty('rwstatsDirection', 'top')"
                >
                  <i class="fa-regular fa-hand-point-up" /> Top
                </button>
                <button
                  class="btn btn-default"
                  :class="{ active: query.rwstatsDirection === 'bottom' }"
                  type="button"
                  data-testid="rwstats-bottom"
                  @click="actions.setProperty('rwstatsDirection', 'bottom')"
                >
                  <i class="fa-regular fa-hand-point-down" /> Bottom
                </button>
              </div>
            </div>
          </div>
          <div v-for="mode in ['count', 'threshold', 'percentage'] as const" :key="mode" class="col-2">
            <div class="input-group">
              <span class="input-group-text equisize-input-group-addon">
                <label>
                  <EditorRadio
                    :name="'rwstatsMode-' + query._id"
                    :value="mode"
                    :current="query.rwstatsMode"
                    :data-testid="'rwstats-mode-' + mode"
                    @save="(v: string) => actions.setProperty('rwstatsMode', v)"
                  />
                  {{ mode.charAt(0).toUpperCase() + mode.slice(1) }}
                </label>
              </span>
              <EditorInput
                v-if="mode === 'count'"
                :value="query.rwstatsCountModeValue"
                :enabled="rwstatsCountModeValueIsEnabled(query)"
                data-testid="q-rwstatsCountModeValue"
                @save="(v: string) => actions.setProperty('rwstatsCountModeValue', v)"
              />
              <EditorInput
                v-else-if="mode === 'threshold'"
                :value="query.rwstatsThresholdModeValue"
                :enabled="rwstatsThresholdModeValueIsEnabled(query)"
                data-testid="q-rwstatsThresholdModeValue"
                @save="(v: string) => actions.setProperty('rwstatsThresholdModeValue', v)"
              />
              <EditorInput
                v-else
                :value="query.rwstatsPercentageModeValue"
                :enabled="rwstatsPercentageModeValueIsEnabled(query)"
                data-testid="q-rwstatsPercentageModeValue"
                @save="(v: string) => actions.setProperty('rwstatsPercentageModeValue', v)"
              />
            </div>
          </div>
          <div class="col-2 offset-2">
            <div class="input-group">
              <span class="input-group-text equisize-input-group-addon">
                <label>
                  <EditorCheckbox
                    :value="query.rwstatsBinTimeEnabled"
                    data-testid="q-rwstatsBinTimeEnabled"
                    @save="(v: boolean) => actions.setProperty('rwstatsBinTimeEnabled', v)"
                  />
                  Bin time
                </label>
              </span>
              <EditorInput
                :value="query.rwstatsBinTime"
                :enabled="query.rwstatsBinTimeEnabled"
                placeholder="60"
                data-testid="q-rwstatsBinTime"
                @save="(v: string) => actions.setProperty('rwstatsBinTime', v)"
              />
            </div>
          </div>
        </div>
      </fieldset>
      <FieldCheckboxes
        :query="query"
        property="rwstatsFields"
        order-property="rwstatsFieldsOrder"
        legend="Stats fields"
        :help="HELP.statsFields"
      />
      <FieldCheckboxes
        :query="query"
        property="rwstatsValues"
        order-property="rwstatsValuesOrder"
        legend="Stats values"
        :help="HELP.statsValues"
      />
      <div class="row">
        <div class="col-4">
          <div class="form-group">
            <EditorSelect
              :value="query.rwstatsPrimaryValue || null"
              :options="primaryValueOptions"
              placeholder="Primary stats value"
              with-empty-option
              data-testid="q-rwstatsPrimaryValue"
              @save="(v: string | string[] | null) => actions.setProperty('rwstatsPrimaryValue', v ?? '')"
            />
          </div>
        </div>
      </div>
    </template>

    <fieldset v-if="query.output === 'rwcount'" class="rwcount-parameters">
      <legend>Count parameters</legend>
      <div class="row">
        <div class="col-5">
          <BuilderField :query="query" prop="rwcountBinSize" label="Bin size" :help="HELP.binSize" suffix="seconds" />
        </div>
        <div class="col-5">
          <BuilderField
            :query="query"
            prop="rwcountLoadScheme"
            label="Load scheme"
            :help="HELP.loadScheme"
            kind="select"
            :options="loadSchemeOptions"
          />
        </div>
        <div class="col-2">
          <div class="form-group">
            <label class="control-label">Skip zeroes <HelpPopover title="skip zeroes" :content="HELP.skipZeroes" /></label>
            <div class="input-group fake-input-group">
              <span class="input-group-text">
                <EditorCheckbox
                  :value="query.rwcountSkipZeroes"
                  data-testid="q-rwcountSkipZeroes"
                  @save="(v: boolean) => actions.setProperty('rwcountSkipZeroes', v)"
                />
              </span>
              <div class="fake-input" />
            </div>
          </div>
        </div>
      </div>
    </fieldset>

    <PresentationFieldset v-if="chartTypes.length" :query="query" />
    <FinalQuery :query="query" />
  </div>
</template>
