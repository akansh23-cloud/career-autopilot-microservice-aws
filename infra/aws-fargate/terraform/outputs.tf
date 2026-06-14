output "alb_dns_name" {
  value       = aws_lb.this.dns_name
  description = "Use this as the temporary API base URL until Route 53/ACM is configured."
}

output "bff_health_url" {
  value       = "http://${aws_lb.this.dns_name}/health"
  description = "Initial BFF health check URL."
}

output "cluster_name" {
  value = aws_ecs_cluster.this.name
}

output "nat_gateway_eip" {
  value       = aws_eip.nat.public_ip
  description = "Whitelist this IP in MongoDB Atlas Network Access."
}

output "secret_name" {
  value = aws_secretsmanager_secret.app.name
}

output "ecr_repositories" {
  value = { for k, repo in aws_ecr_repository.repo : k => repo.repository_url }
}
