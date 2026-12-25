"""Let the deployed agent read the demo tables. Run once, after the first `agentbricks deploy`.

    source .venv/bin/activate
    python -m setup.grant_access

The app runs as its own service principal. It gets SELECT on the demo schema and
permission to use the SQL warehouse, and nothing else.
"""
import os
from pathlib import Path

from dotenv import load_dotenv

from agent.warehouse import namespace

APP_NAME = "agent-bricks-turbo-insights"


def main() -> None:
    from databricks.sdk import WorkspaceClient
    from databricks.sdk.service.catalog import PermissionsChange, Privilege
    from databricks.sdk.service.iam import AccessControlRequest, PermissionLevel

    load_dotenv(Path(__file__).parent.parent / ".env")
    warehouse_id = os.getenv("DATABRICKS_WAREHOUSE_ID")
    if not warehouse_id:
        raise SystemExit("Set DATABRICKS_WAREHOUSE_ID in .env first (python -m setup.load_data prints it).")
    client, ns = WorkspaceClient(), namespace()
    principal = client.apps.get(APP_NAME).service_principal_client_id
    client.grants.update("catalog", ns.split(".")[0],
                         changes=[PermissionsChange(principal=principal, add=[Privilege.USE_CATALOG])])
    client.grants.update("schema", ns, changes=[
        PermissionsChange(principal=principal, add=[Privilege.USE_SCHEMA, Privilege.SELECT])])
    client.permissions.update("warehouses", warehouse_id, access_control_list=[
        AccessControlRequest(service_principal_name=principal, permission_level=PermissionLevel.CAN_USE)])
    print(f"{APP_NAME} can now read {ns} through warehouse {warehouse_id}.")


if __name__ == "__main__":
    main()
