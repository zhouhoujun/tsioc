{{- define "tsdi-gateway.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "tsdi-gateway.fullname" -}}
{{- printf "%s-%s" .Release.Name (include "tsdi-gateway.name" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "tsdi-gateway.labels" -}}
app.kubernetes.io/name: {{ include "tsdi-gateway.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}
