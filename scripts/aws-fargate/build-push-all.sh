#!/usr/bin/env bash
set -euo pipefail

: "${AWS_REGION:=ap-south-1}"
: "${IMAGE_TAG:=${GITHUB_SHA:-latest}}"
: "${ECR_PREFIX:=career-autopilot}"

ACCOUNT_ID="${AWS_ACCOUNT_ID:-$(aws sts get-caller-identity --query Account --output text)}"
REGISTRY="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
MODE="${1:-all}" # all | required | optional

echo "Logging in to ECR: ${REGISTRY}"
aws ecr get-login-password --region "${AWS_REGION}" | docker login --username AWS --password-stdin "${REGISTRY}"

while IFS='|' read -r name dockerfile context port health type; do
  [ -n "${name}" ] || continue
  repo="${ECR_PREFIX}/${name}"
  image="${REGISTRY}/${repo}:${IMAGE_TAG}"
  latest="${REGISTRY}/${repo}:latest"

  if ! aws ecr describe-repositories --region "${AWS_REGION}" --repository-names "${repo}" >/dev/null 2>&1; then
    echo "Creating ECR repository ${repo}"
    aws ecr create-repository \
      --region "${AWS_REGION}" \
      --repository-name "${repo}" \
      --image-scanning-configuration scanOnPush=true \
      --encryption-configuration encryptionType=AES256 >/dev/null
  fi

  echo "Building ${name} from ${dockerfile}"
  docker build -f "${dockerfile}" -t "${image}" "${context}"
  docker tag "${image}" "${latest}"
  docker push "${image}"
  docker push "${latest}"
done < <(node scripts/aws-fargate/list-components.mjs infra/aws-fargate/service-manifest.json "${MODE}")

echo "Pushed ${MODE} images with tag ${IMAGE_TAG}"
