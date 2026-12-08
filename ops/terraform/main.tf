terraform {
  required_version = ">= 1.6.0"
}

variable "environment" {
  type        = string
  description = "Deployment environment (staging, production)"
  default     = "staging"
}

variable "chain_id" {
  type        = number
  description = "Target Giwa chain ID (91342 for Giwa Sepolia)"
  default     = 91342
}

# TODO(SPEC): Bind cloud provider resources (managed Postgres 16, Redis, container services
# for Ponder indexer, Hono API, BullMQ keepers, and Next.js web/admin) once hosting provider is finalized.
output "environment" {
  value = var.environment
}

output "chain_id" {
  value = var.chain_id
}
